// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionField } from '../logic/decision.ts'
import type { EditRead } from '../logic/edit/crs.ts'
import type { SourceFacts } from '../logic/edit/schema.ts'
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { CountsOf, PassCountsOf, SidecarStep } from '../logic/sidecar-pass.ts'
import type { KnownSidecar, PlannedSave, SavedSidecar, SidecarEdit, SidecarFailure, SidecarFailureReason, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'
import type { Tag, TagChange } from '../logic/tag.ts'
import type { XmpCacheRow, XmpCacheSource } from '../logic/xmp-cache.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { Reversal, SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { XmpTime } from '../logic/xmp/model.ts'
import type { FreshRead } from './edit-read.ts'

import { shallowRef } from 'vue'
import { inParallel } from '../api/core.ts'
import { DECISION_FIELDS, sameDecision, UNDECIDED } from '../logic/decision.ts'
import { embeddedSourceOf, embeddedXmpSource } from '../logic/embedded-xmp.ts'
import { foreignFields } from '../logic/foreign-fields.ts'
import { seededSidecar } from '../logic/jpeg-seed.ts'
import { rememberSidecar, withoutOutdated, withoutVanished } from '../logic/known-sidecars.ts'
import { NO_OWN_SAVES, recordSaves, withOwnSaves } from '../logic/own-saves.ts'
import { memberIds } from '../logic/pairing.ts'
import { inChunks, PACK_LIMITS } from '../logic/request-chunks.ts'
import { withMembers } from '../logic/sidecar-etags.ts'
import { failureOf, passOf, stepResult } from '../logic/sidecar-pass.ts'
import { applySaves, CHANGED, isEditAlone, isPair, planSaves, savedSidecars, sidecarTraces, writeLookups } from '../logic/sidecar-sync.ts'
import { countedPictures, withCounts } from '../logic/stats-counts.ts'
import { editlessSources, embeddedRow, pictureState, savedRows, sidecarRow, staleSources, XMP_CACHE_KINDS, xmpCacheSources } from '../logic/xmp-cache.ts'
import { decisionOfValues, sidecarDecision } from '../logic/xmp/decision.ts'
import { readableXmp } from '../logic/xmp/parse.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { readPictureEdit, readServerEdit } from './edit-read.ts'

/** The sidecar endpoints (ADR 0017), the embedded XMP endpoint (ADR 0023) and the XMP cache (ADR 0032). */
export interface SidecarApi {
	lookupXmpCache(fileIds: readonly number[]): Promise<XmpCacheRow[]>
	saveXmpCache(rows: readonly XmpCacheRow[]): Promise<void>
	lookupSidecars(fileIds: readonly number[], sizes?: ReadonlyMap<number, number>): Promise<SidecarLookupAnswer[]>
	lookupEmbeddedXmp(fileIds: readonly number[]): Promise<EmbeddedXmpAnswer[]>
	saveSidecars(items: readonly SidecarSaveItem[]): Promise<SidecarSaveAnswer[]>
}

type Pictures = readonly Picture<ListingEntry>[]
type Paths = ReadonlyMap<Picture<ListingEntry>, ReadonlySet<string>>
type EditOf = (picture: Picture<ListingEntry>) => SidecarEdit
type Pass = ReturnType<typeof passOf>
type Written = { written: number, failed: SidecarFailure[] }

/** A step waiting for its pass, and how to answer its write. */
interface Waiting {
	readonly step: SidecarStep
	readonly resolve: (written: Written) => void
	readonly reject: (error: unknown) => void
}

/** How many batches of files are read at once, so the tiles still find a connection (XMP-006.16). */
const READS_IN_FLIGHT = 3
/** The batches of a read nobody waits for. */
const READS_BEHIND = 1

/** Reads decisions and tags from the sidecars through the XMP cache and writes them to the sidecars, one pass after another, creating missing ones (XMP-003, TAGS-002). */
export function useSidecarSync(api: SidecarApi, now: () => XmpTime, onFailed: (failed: SidecarFailure[]) => void, onSaved: (saved: SavedSidecar[]) => void = () => {}) {
	const known = shallowRef<ReadonlyMap<string, KnownSidecar>>(new Map())
	const knownRows = shallowRef<ReadonlyMap<number, XmpCacheRow>>(new Map())
	const foreign = foreignFields(lastKnown)
	let own = NO_OWN_SAVES
	let isWithheld: (fileId: number) => boolean = () => false
	let waiting: Waiting[] = []
	let passing = false
	/** The last row save asked for; each waits for the one before. */
	let storing: Promise<void> = Promise.resolve()
	/** The sidecars being read again for their edit. */
	const readingEdits = new Set<number>()
	/** How many times sidecars were saved, and the last such save of each file. */
	let saveCount = 0
	const savedAt = new Map<number, number>()

	/** The decision and tags of each picture from the XMP cache, reading and storing the sources whose row does not state them (XMP-006.7); sidecars whose row only lacks the edit are read behind the answer (XMP-006.15), and saved bytes another program replaced are forgotten (XMP-003.60). */
	async function read(pictures: Pictures) {
		known.value = withoutOutdated(known.value, pictures.map(current))
		const sources = xmpCacheSources(pictures)
		if (sources.length === 0) {
			return { decided: [], tagged: [], rows: new Map<number, XmpCacheRow>() }
		}
		const rows = await cachedRows(sources.map(({ entry }) => entry.fileId))
		const stale = staleSources(sources, rows)
		const since = saveCount
		const fresh = await readSources(stale, pictures, READS_IN_FLIGHT, (batch) => storeBehind(batch, since))
		fresh.forEach((row) => rows.set(row.fileId, row))
		const staleIds = new Set(stale.map(({ entry }) => entry.fileId))
		rememberRows([...[...rows.values()].filter(({ fileId }) => !staleIds.has(fileId)), ...fresh])
		fireAndLog(readEdits(editlessSources(sources, rows), pictures), 'Could not read the edits of the sidecars')
		const decided: { picture: Picture<ListingEntry>, decision: Decision }[] = []
		const tagged: { picture: Picture<ListingEntry>, tags: Tag[] }[] = []
		for (const picture of pictures) {
			const { decision, tags, warnings } = pictureState(picture, rows)
			warnings.forEach((warning) => logger.warn('Could not take over the decision of a sidecar', warning))
			if (!sameDecision(decision, UNDECIDED)) {
				decided.push({ picture, decision })
			}
			if (tags.length > 0) {
				tagged.push({ picture, tags })
			}
		}
		return { decided, tagged, rows }
	}

	/** The sidecar's ETag and decision as last read or saved here. */
	function lastKnown(fileId: number) {
		const row = knownRows.value.get(fileId)
		return row === undefined ? undefined : { etag: row.etag, ...decisionOfValues(row, true) }
	}

	/** Keeps the rows, which the XMP export counts its sidecars by; a row an older reader made of the same file version replaces none. */
	function rememberRows(more: readonly XmpCacheRow[]) {
		const newer = more.filter((row) => {
			const held = knownRows.value.get(row.fileId)
			return held?.etag !== row.etag || held.reader <= row.reader
		})
		knownRows.value = new Map([...knownRows.value, ...newer.map((row): [number, XmpCacheRow] => [row.fileId, row])])
	}

	/** The valid and stale rows the cache holds of the files; none, logged, when its lookup failed. */
	async function cachedRows(fileIds: readonly number[]): Promise<Map<number, XmpCacheRow>> {
		try {
			return new Map((await api.lookupXmpCache(fileIds)).map((row) => [row.fileId, row]))
		} catch (error) {
			logger.warn('Could not look up the XMP cache; every sidecar is read', { error })
			return new Map()
		}
	}

	/** Reads the sidecars whose rows hold no edit yet, each once at a time; a row a save replaced meanwhile stays (XMP-006.15). */
	async function readEdits(editless: readonly XmpCacheSource[], pictures: Pictures) {
		const asked = editless.filter(({ entry }) => !readingEdits.has(entry.fileId))
		const before = knownRows.value
		const since = saveCount
		asked.forEach(({ entry }) => readingEdits.add(entry.fileId))
		try {
			await readSources(asked, pictures, READS_BEHIND, (rows) => {
				const unchanged = rows.filter(({ fileId }) => isSameVersion(knownRows.value.get(fileId), before.get(fileId)))
				rememberRows(unchanged)
				storeBehind(unchanged, since)
			})
		} finally {
			asked.forEach(({ entry }) => readingEdits.delete(entry.fileId))
		}
	}

	/** The rows of the sources read now, `inFlight` batches at a time, each handed to `onBatch` as it arrives; a source not read has none (XMP-006.16). */
	function readSources(stale: readonly XmpCacheSource[], pictures: Pictures, inFlight: number, onBatch: (rows: readonly XmpCacheRow[]) => void): Promise<XmpCacheRow[]> {
		const batches = XMP_CACHE_KINDS.flatMap((kind) => inChunks(stale.filter((source) => source.kind === kind), PACK_LIMITS.items))
		const sizes = sizesOf(stale.length === 0 ? [] : pictures)
		return inParallel(batches, inFlight, async (batch) => {
			const rows = await readBatch(batch, sizes)
			onBatch(rows)
			return rows
		})
	}

	/** The rows of one batch of sources. */
	async function readBatch(stale: readonly XmpCacheSource[], sizes: ReadonlyMap<number, number>): Promise<XmpCacheRow[]> {
		const leftOut = (tag: string) => logger.warn('A sidecar tag cannot be stored; it is left out', { tag })
		const sidecars = stale.filter(({ kind }) => kind === 'sidecar').map(({ entry }) => entry)
		const jpegs = stale.filter(({ kind }) => kind === 'embedded').map(({ entry }) => entry)
		const answers = await readOrWarn(sidecars, (ids) => api.lookupSidecars(ids, sizes), 'Could not look up the sidecars; their pictures show what the cache holds')
		const embedded = await readOrWarn(jpegs, api.lookupEmbeddedXmp, 'Could not look up the embedded XMP; its pictures show no tags')
		const rows: XmpCacheRow[] = []
		for (const sidecar of sidecars) {
			const answer = answers.get(sidecar.fileId)
			if (answer?.result === 'read') {
				rows.push(sidecarRow(sidecar.fileId, answer.etag, answer.bytes, leftOut))
			} else if (answer !== undefined) {
				logger.warn('Could not read a sidecar', { fileId: sidecar.fileId, reason: answer.result })
			}
		}
		for (const jpeg of jpegs) {
			const answer = embedded.get(jpeg.fileId)
			const row = answer === undefined ? null : embeddedRow(jpeg, answer, leftOut)
			if (row !== null) {
				rows.push(row)
			} else if (answer !== undefined) {
				logger.warn('Could not read the embedded XMP; the picture shows no tags', { fileId: jpeg.fileId, reason: answer.result })
			}
		}
		return rows
	}

	/** The answers of the files' lookup by file id; none, logged, when the request failed. */
	async function readOrWarn<T>(entries: readonly ListingEntry[], request: (fileIds: readonly number[]) => Promise<T[]>, failure: string): Promise<Map<number, T>> {
		try {
			return await answersById(entries.map(({ fileId }) => fileId), request)
		} catch (error) {
			logger.warn(failure, { error })
			return new Map()
		}
	}

	/** Stores the rows after those queued before them, without anyone waiting; not the row of a file saved after the save count `since`, whose own row is newer. */
	function storeBehind(rows: readonly XmpCacheRow[], since: number) {
		if (rows.length > 0) {
			storing = storing.then(async () => {
				const current = rows.filter(({ fileId }) => (savedAt.get(fileId) ?? 0) <= since)
				if (current.length > 0) {
					await storeRows(current)
				}
			})
			fireAndLog(storing, 'Could not store the rows of the XMP cache')
		}
	}

	/** Stores the rows in the cache; a failure only means they are read again next time. */
	async function storeRows(rows: readonly XmpCacheRow[]) {
		try {
			await api.saveXmpCache(rows)
		} catch (error) {
			logger.warn('Could not save the XMP cache; the sidecars are read again next time', { error })
		}
	}

	/** Writes the fields of each picture's decision, read when the write starts, to its sidecars as a delta; `paths` limits a picture to those sidecars, `counts` rides with its saves, `undoes` makes it an undo of the step that wrote those values. */
	function write(pictures: Pictures, decisionOf: (picture: Picture<ListingEntry>) => Decision, fields: readonly DecisionField[] = DECISION_FIELDS, paths?: Paths, counts?: CountsOf, undoes?: (picture: Picture<ListingEntry>) => Decision) {
		return queued({ pictures, decisionOf, fields, undoes, tags: null, paths, counts })
	}

	/** Writes the tag change to each picture's sidecars, applied to their tags when the write starts; `paths` limits a picture to those sidecars, `counts` rides with its saves. */
	function writeTags(pictures: Pictures, change: TagChange, paths?: Paths, counts?: CountsOf) {
		return queued({ pictures, decisionOf: null, tags: change, paths, counts })
	}

	/** Writes each picture's orientation, read when the write starts, to its sidecars; the decision stays as it is (LOUPE-004.4). `asRead` as for `writeEdit`. */
	function writeOrientation(pictures: Pictures, orientationOf: (picture: Picture<ListingEntry>) => number, asRead = false) {
		return queued({ pictures, decisionOf: null, tags: null, orientationOf, asRead })
	}

	/** Writes each picture's edit, read when the write starts, to its sidecars; the caller shows a failure of an edit alone, `onFailed` does not get it (XMP-003.58). `asRead` never merges over a sidecar changed meanwhile. Where `reversalsOf` names saves, they are taken back instead (EDIT-004.13). Answers also what it did to the sidecars. */
	async function writeEdit(pictures: Pictures, editOf: (picture: Picture<ListingEntry>) => EditWrite, asRead = false, reversalsOf?: (picture: Picture<ListingEntry>) => readonly Reversal[] | null) {
		const traces = new Map<Picture<ListingEntry>, readonly SidecarTrace[]>()
		const onTraces: SidecarStep['onTraces'] = (more) => pictures.forEach((picture) => traces.set(picture, [...(traces.get(picture) ?? []), ...(more.get(picture) ?? [])]))
		const answer = await queued({ pictures, decisionOf: null, tags: null, settingsOf: editOf, reversalsOf, onTraces, asRead })
		return { ...answer, traces }
	}

	/** The edit the picture's newest sidecar states, its crop on the photo as shown in the orientation; `size` is the stored photo's (XMP-003.59). `fresh` reads it from the server. */
	function readEdit(picture: Picture<ListingEntry>, size: Size, source: SourceFacts, orientation: number, fresh?: FreshRead): Promise<{ read: EditRead, orientation?: number } | { failed: SidecarFailureReason }> {
		const lookup = (ids: readonly number[]) => api.lookupSidecars(ids, sizesOf([picture]))
		const photo = { size, source, orientation }
		return fresh === undefined
			? readPictureEdit(picture, photo, () => known.value, lookup, logger)
			: readServerEdit(picture, photo, fresh, () => known.value, lookup, (path, sidecar) => remember(picture, path, sidecar), logger)
	}

	/** Holds the sidecar's bytes as last read, which the next write merges into; null forgets one that is gone. */
	function remember(picture: Picture<ListingEntry>, path: string, sidecar: Omit<KnownSidecar, 'members'> | null) {
		const next = new Map(known.value)
		if (sidecar === null) {
			next.delete(path)
		} else {
			rememberSidecar(next, picture, path, sidecar)
			const packet = sidecar.saved === null ? null : readableXmp(sidecar.saved.bytes)
			if (sidecar.saved !== null && packet !== null) {
				foreign.met(sidecar.fileId, sidecar.saved.etag, sidecarDecision(packet, isPair(picture)))
			}
		}
		known.value = next
	}

	/** Answers the step's write once a pass has written it with the steps waiting beside it. */
	function queued(step: SidecarStep): Promise<Written> {
		return new Promise((resolve, reject) => {
			waiting.push({ step, resolve, reject })
			if (!passing) {
				passing = true
				fireAndLog(passes(), 'Could not run the sidecar passes')
			}
		})
	}

	/** Runs one pass after another while steps wait, each over all that wait when it starts. */
	async function passes() {
		await Promise.resolve()
		while (waiting.length > 0) {
			const steps = waiting
			waiting = []
			const pass = passOf(steps.map(({ step }) => step))
			const merging = passOf(steps.map(({ step }) => step).filter(({ asRead }) => asRead !== true))
			try {
				const { failed, refused } = await writeNow(pass, merging, steps.map(({ step }) => step))
				const own = [...failed.filter((failure) => !refused.some((each) => samePath(each, failure))), ...refused]
				steps.forEach(({ step, resolve }) => resolve(stepResult(step, step.asRead === true ? own : failed)))
			} catch (error) {
				steps.forEach(({ reject }) => reject(error))
			}
		}
		passing = false
	}

	/** One pass: a round, and one more for the sidecars that changed meanwhile, which carries the counts no saved save carried; a failure carries a tag change for a retry. A changed sidecar `refused` the writes made as read, and only the `merging` ones are merged over it. */
	async function writeNow({ pictures, editOf, paths, countsOf, asRead }: Pass, merging: Pass, steps: readonly SidecarStep[]) {
		const first = await round(pictures, editOf, countsOf, paths)
		const merges = (picture: Picture<ListingEntry>) => merging.pictures.includes(picture)
		const again = new Map<Picture<ListingEntry>, Set<string>>()
		first.changed.filter(({ picture, path }) => !asRead.has(picture) || (merges(picture) && (merging.paths.get(picture)?.has(path) ?? true)))
			.forEach(({ picture, path }) => again.set(picture, (again.get(picture) ?? new Set()).add(path)))
		const editAgain = (picture: Picture<ListingEntry>) => (merges(picture) ? merging.editOf(picture) : editOf(picture))
		const second = await round([...again.keys()], editAgain, (picture, spared) => (first.counted.has(picture) ? {} : countsOf(picture, spared)), again)
		steps.forEach(({ onTraces }) => [first, second].forEach(({ traces }) => onTraces?.(traces)))
		const changed = (saves: readonly PlannedSave[]): SidecarFailure[] => saves.map(({ path, picture }) => ({ path, picture, reason: CHANGED }))
		const refused = changed(first.changed.filter(({ picture }) => asRead.has(picture)))
		const unmerged = changed(second.changed)
		const failed = [...first.failed.filter(({ picture, path }) => again.get(picture)?.has(path) !== true), ...second.failed, ...unmerged].map((failure) => failureOf(failure, editAgain(failure.picture)))
		const reported = failed.filter(({ picture }) => (!asRead.has(picture) || merges(picture)) && !isEditAlone(editAgain(picture)))
		if (reported.length > 0) {
			onFailed(reported)
		}
		return { failed, refused }
	}

	/** Reads the sidecars honeycomb holds no bytes of, merges the edits and saves them with the counts in one request each. */
	async function round(pictures: Pictures, editOf: EditOf, countsOf: PassCountsOf, paths?: Paths) {
		const answers = new Map<number, SidecarLookupAnswer>()
		const asked = new Set<number>()
		const lookUpNew = async () => {
			const ids = pictures.flatMap((picture) => writeLookups(picture, known.value, paths?.get(picture))).filter((id) => !asked.has(id))
			ids.forEach((id) => asked.add(id))
			const found = await lookUp(ids, (each) => api.lookupSidecars(each, sizesOf(pictures)), 'Could not look up the sidecars to write')
			found.forEach((answer, id) => answers.set(id, answer))
			return ids.length > 0
		}
		await lookUpNew()
		// Before the embedded XMP, which counts again once a JPEG sidecar is forgotten.
		known.value = withoutVanished(known.value, pictures, answers)
		const embeddedIds = pictures.flatMap((picture) => embeddedXmpSource(picture, known.value)?.fileId ?? [])
		const embedded = await lookUp(embeddedIds, api.lookupEmbeddedXmp, 'Could not look up the embedded XMP to write')
		// A visit may have forgotten bytes meanwhile (XMP-003.60).
		while (await lookUpNew()) { /* until every sidecar has bytes or an answer */ }
		const time = now()
		const planned = pictures.map((picture) => planSaves(picture, editOf(picture), known.value, answers, time, paths?.get(picture), embedded, foreign))
		planned.flatMap(({ failed }) => failed).filter(({ reason }) => reason === 'selfCheck')
			.forEach(({ picture }) => logger.error('A written sidecar does not read back as merged; it is not sent', { fileIds: memberIds(picture) }))
		const spared = new Map(planned.flatMap(({ failed }) => failed).flatMap(({ picture, stated }) => (stated === undefined ? [] : [[picture, stated] as const])))
		const saves = withMembers(withCounts(planned.flatMap(({ saves }) => saves), (picture) => countsOf(picture, spared.get(picture) ?? {})), isWithheld)
		const saved = await save(saves)
		return { failed: [...planned.flatMap(({ failed }) => failed), ...saved.failed], changed: saved.changed, counted: saved.counted, traces: saved.traces }
	}

	/** The lookup's answers by file id; none, logged, when the request failed. */
	async function lookUp<T>(fileIds: number[], request: (fileIds: readonly number[]) => Promise<T[]>, failure: string): Promise<Map<number, T>> {
		try {
			return await answersById(fileIds, request)
		} catch (error) {
			logger.error(failure, { error })
			return new Map()
		}
	}

	/** Saves the sidecars and remembers what was saved; `counted` names the pictures whose counts were saved. */
	async function save(saves: PlannedSave[]) {
		if (saves.length === 0) {
			return { failed: [], changed: [], counted: new Set<Picture<ListingEntry>>(), traces: sidecarTraces([], null) }
		}
		let answers: SidecarSaveAnswer[] | null = null
		try {
			answers = await api.saveSidecars(saves.map(({ item }) => item))
		} catch (error) {
			logger.error('Could not save the sidecars', { error })
		}
		const applied = applySaves(saves, answers, known.value)
		known.value = applied.known
		own = recordSaves(own, saves, answers)
		const saved = savedSidecars(saves, answers ?? [])
		if (saved.length > 0) {
			onSaved(saved)
		}
		const savedNow = savedRows(saves, answers ?? [])
		saveCount++
		savedNow.forEach(({ fileId }) => savedAt.set(fileId, saveCount))
		rememberRows(savedNow)
		await storeRows(savedNow)
		return { ...applied, counted: countedPictures(saves, answers), traces: sidecarTraces(saves, answers) }
	}

	/** Creates the sidecar at the path seeded from the source sidecar read again and the JPEG's embedded XMP, before *Remove RAWs* (DELETE-003.12); true when saved or nothing was to seed. */
	async function seed(picture: Picture<ListingEntry>, path: string, source: ListingEntry): Promise<boolean> {
		const answers = await lookUp([source.fileId], api.lookupSidecars, 'Could not read the RAW sidecar again to seed the JPEG sidecar')
		const jpeg = embeddedXmpSource(picture, known.value)
		const embedded = jpeg === null ? new Map<number, EmbeddedXmpAnswer>() : await lookUp([jpeg.fileId], api.lookupEmbeddedXmp, 'Could not read the embedded XMP to seed the JPEG sidecar')
		const seeded = seededSidecar(answers.get(source.fileId), jpeg === null ? { packet: null } : embeddedSourceOf(embedded.get(jpeg.fileId)), now())
		if (seeded === null) {
			return true
		}
		const reason = 'reason' in seeded ? seeded.reason : await unsavedReason({ picture, path, before: null, item: { path, bytes: seeded.bytes } })
		if (reason !== undefined) {
			logger.warn('Could not seed the JPEG sidecar; the RAW stays', { fileId: source.fileId, reason })
		}
		return reason === undefined
	}

	/** Why the sidecar was not saved; a seed is never merged, so one that answers `changed` stays unsaved. */
	async function unsavedReason(planned: PlannedSave): Promise<SidecarFailureReason | undefined> {
		const { failed, changed } = await save([planned])
		return changed.length > 0 ? CHANGED : failed[0]?.reason
	}

	/** Whether a write to the picture's sidecars needs no lookup first: honeycomb holds the current bytes of each (XMP-008.21). */
	function writesWithoutRead(picture: Picture<ListingEntry>): boolean {
		return writeLookups(picture, known.value).length === 0 && embeddedXmpSource(picture, known.value) === null
	}

	/** The picture with its sidecars as honeycomb last saved them, which a delete sends (DELETE-002.17). */
	function current(picture: Picture<ListingEntry>) {
		return withOwnSaves(picture, own)
	}

	const withholdEtags = (withheld: typeof isWithheld) => void (isWithheld = withheld)
	return { read, withholdEtags, write, writeTags, writeOrientation, writeEdit, readEdit, seed, current, writesWithoutRead, known, rows: knownRows }
}

/** Whether both rows were made of the same file version by the same reader; each look-up parses new objects. */
function isSameVersion(left: XmpCacheRow | undefined, right: XmpCacheRow | undefined): boolean {
	return left?.etag === right?.etag && left?.reader === right?.reader
}

/** The lookup's answers by file id, without a request for no ids. */
async function answersById<T>(fileIds: readonly number[], request: (fileIds: readonly number[]) => Promise<T[]>): Promise<Map<number, T>> {
	if (fileIds.length === 0) {
		return new Map()
	}
	const answers = await request(fileIds)
	return new Map(fileIds.map((fileId, index) => [fileId, answers[index]!]))
}

/** The listed size of each sidecar of the pictures, by file id, which the lookup packs its requests by. */
function sizesOf(pictures: Pictures): Map<number, number> {
	return new Map(pictures.flatMap((picture) => picture.sidecars.map(({ fileId, size }): [number, number] => [fileId, size])))
}

/** Whether both failures name the same sidecar of the same picture. */
function samePath(left: SidecarFailure, right: SidecarFailure): boolean {
	return left.picture === right.picture && left.path === right.path
}
