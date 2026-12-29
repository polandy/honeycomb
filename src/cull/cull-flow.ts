// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Decision, StoredDecision } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { OpenedSource } from '../logic/opened-source.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { ReductionPlan } from '../logic/series-reduction.ts'
import type { Settings } from '../logic/settings.ts'
import type { SavedSidecar } from '../logic/sidecar-sync.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { CountSign } from '../logic/stats-counts.ts'
import type { TagChange } from '../logic/tag.ts'
import type { DecisionStep, EditStep, PickRestStep, ReductionStep, SeriesStep, TagStep, UndoStep } from '../logic/undo.ts'
import type { ListedAccess } from '../logic/writability.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Settled } from './cull-history.ts'
import type { CullApi } from './cull-seams.ts'
import type { FlagTakenBack } from './cull-writes.ts'

import { computed, shallowRef, watch } from 'vue'
import { sharpnessBy } from '../hashes/quality-of.ts'
import { warmMembers } from '../logic/cull.ts'
import { resolveChange } from '../logic/decision-change.ts'
import { COUNT_STATE, countsAsDecided, UNDECIDED } from '../logic/decision.ts'
import { doneFolderDecided } from '../logic/done-folder.ts'
import { redoIntent } from '../logic/failed-writes.ts'
import { listedPictures } from '../logic/listing.ts'
import { folderSetOf, folderSource } from '../logic/opened-source.ts'
import { memberIds, pairPictures } from '../logic/pairing.ts'
import { emptyReason, matchesFilters, pictureFolders, progress } from '../logic/picture-filter.ts'
import { listedRows, pictureFlag, readDecision } from '../logic/picture-flag.ts'
import { pictureIndex } from '../logic/picture-index.ts'
import { positionFileId } from '../logic/resume-position.ts'
import { reductionPlan as planReduction } from '../logic/series-reduction.ts'
import { pairingSettings } from '../logic/settings.ts'
import { readEtags, savedEtags } from '../logic/sidecar-etags.ts'
import { inDoneSeries } from '../logic/stored-series.ts'
import { inverseChange } from '../logic/tag.ts'
import { withoutFiles } from '../logic/trash-report.ts'
import { clearEntry, EDIT_STEP, pickRestEntry, reductionEntry, tagStep, undoEntry } from '../logic/undo.ts'
import { NO_ACCESS } from '../logic/writability.ts'
import { useSeriesEdits } from '../series/series-edits.ts'
import { useSeries } from '../series/series-flow.ts'
import { useStoredSeries } from '../series/stored-series-run.ts'
import { useViewOptions } from '../settings/view-options.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { nameComparer } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { usePreviewWarmer } from '../shared/preview-warmer.ts'
import { useCullAccess } from './cull-access.ts'
import { useAdoptedResults } from './cull-adopted.ts'
import { useCullSteps } from './cull-core.ts'
import { syncFlags } from './cull-flag-sync.ts'
import { useCullFlags } from './cull-flags.ts'
import { stepGone } from './cull-gone.ts'
import { useCullTags } from './cull-tags.ts'
import { narrowPictures, useCullView } from './cull-view.ts'
import { useCullWrites } from './cull-writes.ts'
import { useFolderRows } from './folder-rows.ts'
import { useWaitingSteps } from './waiting-steps.ts'

/** A step of the cull's undo history. */
export type CullStep = UndoStep<Picture<ListingEntry>>

/** The open cull, its view settings and the folder picker's state; it pairs and shows singles as the settings say; `onFlagsNotSaved` hears how many photos got their flag back, a function that saves the same flags again, and the photos; `onEditStep` puts a saved edit into effect again, or takes it back when `back` (EDIT-004.13). */
export function useCull(api: CullApi, storage: BrowserStorage, settings: () => Settings, sidecars: SidecarWrites, onFlagsNotSaved: (photos: number, tryAgain: () => void, pictures: readonly Picture<ListingEntry>[]) => void = () => undefined, onEditStep: (step: EditStep, back: boolean, settled?: Settled) => void = () => undefined) {
	const compareNames = nameComparer()
	const source = shallowRef<OpenedSource | null>(null)
	const folderSet = computed(() => folderSetOf(source.value))
	const entries = shallowRef<readonly ListingEntry[]>([])
	const paired = shallowRef<Picture<ListingEntry>[]>([])
	/** The pictures the server's cap left out of the listing. */
	const omitted = shallowRef(0)
	const pairingKey = computed(() => JSON.stringify(pairingSettings(settings())))
	const pairing = computed(() => JSON.parse(pairingKey.value) as PairingSettings)
	/** Set while the cap cut the folder set: the photos the grid shows of all of them. */
	const capped = computed(() => (omitted.value > 0 ? { shown: paired.value.length, total: paired.value.length + omitted.value } : null))
	const indexed = computed(() => pictureIndex(paired.value))
	const adopted = useAdoptedResults()
	/** The listed or adopted picture a file id belongs to, or undefined for a file id of none. */
	const pictureOf = (fileId: PictureId) => indexed.value.get(fileId) ?? adopted.pictureOf(fileId)
	/** The file ids of the listing and the adopted results, whose reads and steps still apply. */
	const liveIds = () => new Set([...entries.value.map((entry) => entry.fileId), ...adopted.ids()])
	const pictures = computed(() => (settings().showSingles ? paired.value : paired.value.filter((picture) => picture.raw !== null && picture.rendered !== null)))
	/** The file ids a read or a step has set, so a later read leaves them as they are (XMP-003.3). */
	let settled = new Set<PictureId>()
	/** The file ids whose sidecars are not read yet, so the photo shows as loading and a rating waits (XMP-003.55). */
	const unread = shallowRef<ReadonlySet<PictureId>>(new Set())
	const readings = new Map<PictureId, Promise<void>>()
	const waitingSteps = useWaitingSteps()
	const access = useCullAccess()
	const flags = useCullFlags(api.flags)
	sidecars.withholdEtags?.(flags.isTakeOverUnsaved)
	let opening = 0
	const storedSeries = useStoredSeries(api, () => opening)
	const steps = useCullSteps<TagStep<Picture<ListingEntry>> | SeriesStep | EditStep>({
		storedOf: () => UNDECIDED,
		write: ({ to, before, back }) => store(to, before, back ? -1 : 1),
		effects: (step, back, settled) => (step.kind === 'tags'
			? changeTags(step.pictures, back ? inverseChange(step.change) : step.change, back ? -1 : 1)
			: step.kind === EDIT_STEP ? onEditStep(step, back, settled) : fireAndLog(storedSeries.store(back ? step.before : step.after), 'Could not store the series')),
		gone: (step) => stepGone(step, liveIds()),
	})

	/** Whether a step on the picture is saved and written through (XMP-008.12). */
	const writesThrough = (picture: Picture<ListingEntry>) => access.writabilityOf(picture) === 'writable'
	const tags = useCullTags(api.tags, sidecars.writeTags, writesThrough)
	const writes = useCullWrites(flags, sidecars, { decisions: steps, pictureOf, writesThrough, writeFlags: () => settings().writeFlagsToXmp, onFlagsNotSaved: (taken) => onFlagsNotSaved(taken.length, () => tryAgain(taken), taken.map(({ picture }) => picture)), redo: (field, to, pictures) => decide(redoIntent(field, to), pictures) })
	const folderPaths = computed(() => pictureFolders(pictures.value, compareNames))
	const folders = computed(() => folderPaths.value.length)
	const options = useViewOptions(storage, () => folders.value)
	const { filters, sortOrder } = options
	/** Whether the cull is a large subtree listed by section, which groups by folder (BROWSE-005). */
	const sectioned = shallowRef(false)
	const grouped = computed(() => sectioned.value || options.grouped.value)
	const decisionOf = steps.decisionOf
	const passes = (picture: Picture<SourceEntry>) => matchesFilters(picture, decisionOf(picture), tags.tagsOf(picture), filters.value, api.isEdited)
	const filtered = { decisionOf, tagsOf: tags.tagsOf, isStepped: steps.isStepped, isEdited: api.isEdited }
	const view = useCullView({ pictures: () => pictures.value, filters: () => filters.value, sortOrder: () => sortOrder.value, grouped: () => grouped.value, compareNames, ...filtered })
	const folderRows = useFolderRows({ reading: () => unread.value.size > 0, open: () => folderSet.value !== null })
	const decidedByFlagOrSeries = (picture: Picture<SourceEntry>) => countsAsDecided(decisionOf(picture), inDoneSeries(picture, storedSeries.rows.value))
	/** The open pictures of a folder set's done folders that count as decided (FOLDERS-006.19). */
	const doneFolders = computed(() => (folderSet.value === null
		? new Set<PictureId>()
		: doneFolderDecided(pictures.value, folderRows.rows(), {
				key: positionFileId,
				folder: (picture) => picture.folder,
				open: (picture) => !decidedByFlagOrSeries(picture),
				mtime: (picture) => (picture.rendered ?? picture.raw)?.mtime ?? 0,
			})))
	/** Whether the picture counts as decided, an unflagged one in a done series or a done folder too (SERIES-005.14, FOLDERS-006.19). */
	const decidedOf = (picture: Picture<SourceEntry>) => decidedByFlagOrSeries(picture) || doneFolders.value.has(positionFileId(picture))
	const cullProgress = computed(() => progress(pictures.value, decidedOf))
	const empty = computed(() => emptyReason(filters.value, pictures.value.length, options.defaults.value.flags))
	const seriesState = useSeries(api, storage, () => pictures.value, decisionOf, () => storedSeries.rows.value)
	const warmer = usePreviewWarmer(api.warmPreviews, storage)
	const seriesEdits = useSeriesEdits({ record: steps.record, rows: () => storedSeries.rows.value, newId: storedSeries.newId, seriesOf: () => seriesState.seriesOf.value })

	/** Pairs the listed entries into the grid's pictures. */
	function pair(listed: readonly ListingEntry[]) {
		paired.value = pairPictures(listed, pairing.value)
	}

	/** Shows the pictures of the confirmed folders with fresh filters and the listing's flags, then reads their sidecars. */
	function open(set: FolderSet, listed: readonly ListingEntry[], listedAccess: ListedAccess = NO_ACCESS) {
		source.value = folderSource(set)
		sectioned.value = false
		access.open(listedAccess)
		omitted.value = listedAccess.omitted ?? 0
		opening++
		const listedIds = new Set(listed.map((entry) => entry.fileId))
		const kept = adopted.keep((fileId) => listedIds.has(fileId))
		// a result whose sidecars are still read is read again, the others keep their decisions
		const reread = kept.filter((picture) => !memberIds(picture).every((fileId) => settled.has(fileId)))
		const carried = kept.filter((picture) => !reread.includes(picture)).flatMap((picture) => memberIds(picture).map((fileId) => ({ fileId, ...decisionOf(picture) })))
		entries.value = listed
		pair(listed)
		steps.open()
		steps.put([...listedRows([...paired.value, ...reread]), ...carried])
		settled = new Set()
		settle(carried)
		unread.value = new Set()
		readings.clear()
		tags.reset(new Set(carried.map(({ fileId }) => fileId)))
		storedSeries.reset()
		tags.loadList()
		options.reset()
		warmer.warm(warmMembers(view.value))
		loadDecisions(paired.value)
		if (reread.length > 0) {
			readPictures(reread)
		}
	}

	watch(pairing, () => {
		pair(entries.value)
		loadDecisions(paired.value)
	})

	/** Reads the stored series and the sidecars of every picture. */
	function loadDecisions(opened: readonly Picture<ListingEntry>[]) {
		storedSeries.load(opened)
		readPictures(opened)
	}

	/** Shows the sidecars' values of the pictures no read or step has set yet, with the listing's flag, takes over those without a row and syncs the others' flags (XMP-003.3, .34–.36, .46–.49, TAGS-002.2). */
	function readPictures(read: readonly Picture<ListingEntry>[]) {
		const pairedBy = pairingKey.value
		const cull = opening
		const waiting = read.flatMap(memberIds).filter((fileId) => !settled.has(fileId))
		const reading = sidecars.read(read).then((fromSidecars) => {
			if (opening !== cull || pairingKey.value !== pairedBy) {
				return
			}
			const live = liveIds()
			const kept = read.filter((picture) => memberIds(picture).every((fileId) => live.has(fileId)))
			const keptSet = new Set(kept)
			tags.fromSidecars(fromSidecars.tagged.filter(({ picture }) => keptSet.has(picture)))
			const stated = new Map(fromSidecars.decided.map(({ picture, decision }) => [picture, decision]))
			const fresh = kept.filter((picture) => !memberIds(picture).some((fileId) => settled.has(fileId)))
			const rows = fresh.flatMap((picture) => memberIds(picture).map((fileId) => ({ fileId, ...readDecision(pictureFlag(picture), stated.get(picture) ?? UNDECIDED) })))
			steps.put(rows)
			settle(rows)
			const unlisted = fresh.filter((picture) => pictureFlag(picture) === null)
			const unlistedIds = new Set(unlisted.flatMap(memberIds))
			flags.takeOver(rows.filter(({ fileId }) => unlistedIds.has(fileId)), new Map(unlisted.flatMap((picture) => [...readEtags(picture, fromSidecars.rows)])))
			fireAndLog(syncFlags(fresh, fromSidecars.rows, flags, sidecars, { decisions: steps, writesThrough, writeBack: settings().writeFlagsToXmp, isOpen: () => opening === cull }), 'Could not sync the flags with the sidecars')
		}).catch((error: unknown) => logger.error('Could not read the sidecars; the photos show the listing\'s flags', { error })).finally(() => {
			if (opening === cull) {
				const done = new Set(waiting)
				unread.value = new Set([...unread.value].filter((fileId) => !done.has(fileId)))
				waiting.forEach((fileId) => readings.delete(fileId))
			}
		})
		unread.value = new Set([...unread.value, ...waiting])
		waiting.forEach((fileId) => readings.set(fileId, reading))
	}

	/** Decides the search results beside the open folders: their flag rows show, their sidecars are read once and their folders' permissions gate them (SEARCH-005). */
	function adopt(results: readonly Picture<ListingEntry>[], listedAccess: ListedAccess) {
		access.adopt(listedAccess)
		const fresh = adopted.add(results, (fileId) => indexed.value.has(fileId))
		if (fresh.length > 0) {
			steps.put(listedRows(fresh))
			readPictures(fresh)
		}
	}

	/** Whether the picture's sidecars are not read yet. */
	const isUnread = (picture: Picture<SourceEntry>) => memberIds(picture).some((fileId) => unread.value.has(fileId))

	/** Reads the opened picture's sidecars ahead of the rest of the folder set, when they are not read yet (XMP-003.55). */
	function readFirst(picture: Picture<ListingEntry>) {
		if (isUnread(picture)) {
			readPictures([picture])
		}
	}

	/** Marks the rows' files as set, so no read overrides them. */
	function settle(rows: readonly StoredDecision[]) {
		for (const { fileId } of rows) {
			settled.add(fileId)
		}
	}

	/** The pictures with their decisions, as the decision rules take them. */
	const decided = <P extends Picture<SourceEntry>>(chosen: readonly P[]) => chosen.map((picture) => ({ picture, decision: decisionOf(picture) }))

	/** Decides the writable pictures, keeps the step for undo and returns it, or null when nothing changes, all are locked (XMP-008.9) or it waits for a sidecar read, which then hands its step to `deferred` (XMP-003.55). */
	function decide(intent: DecisionIntent, chosen: readonly Picture<SourceEntry>[], deferred?: (step: DecisionStep | null) => void): DecisionStep | null {
		const waiting = intent.kind === 'rating' || intent.kind === 'colourLabel' ? chosen.filter(isUnread) : []
		if (waiting.length > 0) {
			const cull = opening
			const reads = waiting.flatMap(memberIds).flatMap((fileId) => readings.get(fileId) ?? [])
			waitingSteps.after(reads, () => {
				if (opening === cull) {
					const step = decide(intent, chosen)
					deferred?.(step)
				}
			})
			return null
		}
		return access.gate(listedPictures(chosen), (writable) => steps.record(undoEntry(decided(writable), resolveChange(intent, decided(writable)))))
	}

	/** Gives the photos the flag their failed save had, as ordinary decisions, but not a photo whose flag changed since it was taken back (XMP-008.18). */
	function tryAgain(taken: readonly FlagTakenBack[]) {
		for (const flag of new Set(taken.map(({ to }) => to))) {
			const pictures = taken.filter((each) => each.to === flag && decisionOf(each.picture).flag === each.from).map(({ picture }) => picture)
			if (pictures.length > 0) {
				decide({ kind: 'flag', flag }, pictures)
			}
		}
	}

	/** Picks one picture and rejects the rest as one undo step (SERIES-001.9), or null when nothing changes. */
	function pickRest(picked: Picture<SourceEntry>, rest: readonly Picture<SourceEntry>[]): PickRestStep | null {
		const [listedPick, ...listedRest] = listedPictures([picked, ...rest])
		return access.gate([listedPick!, ...listedRest], (writable) => steps.record(pickRestEntry(decided([listedPick!])[0]!, decided(writable.filter((picture) => picture !== picked)))), listedPick)
	}

	/** Applies the tag change to the pictures as one undo step and returns it, or null when nothing changes (TAGS-003.10, .11). */
	function tag(change: TagChange, chosen: readonly Picture<SourceEntry>[]): TagStep<Picture<ListingEntry>> | null {
		return access.gate(listedPictures(chosen), (writable) => steps.record(tagStep(writable, tags.tagsOf, change)))
	}

	/** How many rateable pictures *Clear picks/rejects* would reset (GRID-001.22). */
	const clearable = computed(() => clearEntry(decided(pictures.value.filter(writesThrough)))?.names.length ?? 0)

	/** Resets the rateable pictures of the folder set to unflagged without Keep RAW as one undo step, or null when nothing changes (GRID-001.22). */
	function clearFlags(): DecisionStep | null {
		return steps.record(clearEntry(decided(pictures.value.filter(writesThrough))))
	}

	/** The series *Reduce series to the sharpest* would decide (SERIES-008.1). */
	const reductionPlan = computed(() => planReduction(seriesState.everySeries.value, { sharpnessOf: sharpnessBy(seriesState.qualityOf), decisionOf, writable: writesThrough }))

	/** Picks the sharpest of each planned series and rejects the rest as one undo step, or null when nothing changes (SERIES-008.5). */
	function reduceSeries(plan: ReductionPlan<Picture<ListingEntry>>): ReductionStep | null {
		return steps.record(reductionEntry(plan.reduced.map(({ kept, rejected }) => ({ picked: decided([kept])[0]!, rest: decided(rejected) }))))
	}

	/** Writes the rows a step just showed through, counting by the sign. */
	function store(rows: readonly StoredDecision[], before: ReadonlyMap<PictureId, Decision>, sign: CountSign) {
		settle(rows)
		writes.write(rows, before, sign)
	}

	/** Changes the tags of the pictures as a step says, counting each by the sign. */
	function changeTags(chosen: readonly Picture<ListingEntry>[], change: TagChange, sign: CountSign) {
		tags.change(chosen, change, sign)
	}

	/** Takes trashed files out of the pictures; returns what each affected picture became (ADR 0013). */
	function removeFiles(fileIds: ReadonlySet<PictureId>) {
		const { pictures: left, replaced } = withoutFiles(paired.value, fileIds, pairing.value)
		entries.value = entries.value.filter((entry) => !fileIds.has(entry.fileId))
		paired.value = left
		return replaced
	}

	/** Records the ETags of the sidecars honeycomb saved for their members (XMP-003.45). */
	const sidecarsSaved = (saved: readonly SavedSidecar[]) => flags.record(savedEtags(saved))

	/** Puts files back into the listing and pairs it again; the restored pictures not set yet show their listed flags, then their sidecars are read. */
	function restoreFiles(restored: readonly ListingEntry[]) {
		entries.value = [...entries.value, ...restored]
		pair(entries.value)
		const fileIds = new Set(restored.map((entry) => entry.fileId))
		storedSeries.restore([...fileIds])
		const pictures = paired.value.filter((picture) => memberIds(picture).some((fileId) => fileIds.has(fileId)))
		steps.put(listedRows(pictures.filter((picture) => !memberIds(picture).some((fileId) => settled.has(fileId)))))
		readPictures(pictures)
	}

	/** Opens a large subtree with no picture listed yet; its sections append their folders (BROWSE-005). */
	function openSectioned(set: FolderSet) {
		open(set, [])
		sectioned.value = true
	}

	/** Adds a section's listed folder to the open cull, its pictures read as restored ones are. */
	function append(listed: readonly ListingEntry[], listedAccess: ListedAccess) {
		access.add(listedAccess)
		omitted.value += listedAccess.omitted ?? 0
		restoreFiles(listed)
	}

	return {
		writabilityOf: access.writabilityOf,
		takeFolderRows: folderRows.take,
		flushFlags: flags.flush,
		flushSteps: waitingSteps.flush,
		waitingSteps: waitingSteps.count,
		pendingFlags: flags.pending,
		savingFlags: flags.saving,
		writesNotSaved: writes.notSaved,
		retrySave: writes.retrySave,
		writesFailed: writes.failures,
		hideFlags: flags.hide,
		takeSkipped: access.takeSkipped,
		source,
		folderSet,
		pictures,
		pictureOf,
		pairing,
		folderPaths,
		folders,
		grouped,
		sectioned,
		/** Compares folder and file names as the grid orders them. */
		compareNames,
		view,
		progress: cullProgress,
		capped,
		filters,
		pageView: options.pageView,
		preset: options.preset,
		defaultFilters: options.defaults,
		activeFilters: options.activeFilters,
		empty,
		sortOrder,
		filtersOpen: options.filtersOpen,
		pickerOpen: options.pickerOpen,
		groupByFolder: options.groupByFolder,
		tileSize: options.tileSize,
		tags,
		decisionOf,
		isUnread,
		sidecarsLoading: computed(() => unread.value.size > 0),
		/** Whether the decided count is not final: sidecars or the first folder rows are still read (DECISIONS-002.24). */
		countSettling: computed(() => folderRows.countState.value === COUNT_STATE.SETTLING),
		countState: folderRows.countState,
		readFirst,
		adopt,
		saveFlags: writes.saveFlags,
		/** Shows rows given outside the cull, by the loupe's group, without a step; no read overrides them (LOUPE-005). */
		showSaved: (rows: readonly StoredDecision[]) => void (steps.put(rows), settle(rows)),
		decidedOf,
		passes,
		/** The found photos that pass the filters, as the grid narrows a folder's (SEARCH-003.5). */
		narrow: (found: readonly Picture<ListingEntry>[], by: Filters) => narrowPictures(found, by, filtered),
		common: steps.common,
		/** Keeps a saved edit for undo without writing it again (EDIT-004.13). */
		note: (step: EditStep) => steps.note(step),
		series: seriesState.series,
		everySeries: seriesState.everySeries,
		seriesOf: seriesState.seriesOf,
		rejectedWithSeries: seriesState.rejectedWithSeries,
		qualityOf: seriesState.qualityOf,
		openSeries: seriesState.openSeries,
		seriesLoading: storedSeries.loading,
		/** Whether no read or hash still to come can change which pictures form a series (LOUPE-001.46). */
		seriesSettled: computed(() => !storedSeries.loading.value && !seriesState.hashesPending.value && unread.value.size === 0),
		holdHashes: seriesState.holdHashes,
		hashProgress: seriesState.hashProgress,
		/** Whether the grid hashes nothing while a Similarity run hashes (SERIES-003.33). */
		hashesPaused: computed(() => api.paused?.() ?? false),
		decide,
		pickRest,
		clearable,
		clearFlags,
		reductionPlan,
		reduceSeries,
		tag,
		...seriesEdits,
		undo: steps.undo,
		redo: steps.redo,
		/** Whether a step is left to take back (LOUPE-002.25). */
		undoable: steps.undoable,
		recorded: steps.recorded,
		open,
		removeFiles,
		restoreFiles,
		openSectioned,
		append,
		sidecarsSaved,
		setFlags: options.setFlags,
		setPageView: options.setPageView,
		toggleFiltersOff: options.toggleFiltersOff,
		setTileSize: options.setTileSize,
	}
}
