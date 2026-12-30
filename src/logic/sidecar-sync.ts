// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta, DecisionField } from './decision.ts'
import type { EmbeddedXmpAnswer } from './embedded-xmp.ts'
import type { KnownBy, Owned } from './known-sidecars.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { SavedEtag } from './sidecar-etags.ts'
import type { StatsCounts } from './stats-counts.ts'
import type { TagChange } from './tag.ts'
import type { SidecarBytes } from './xmp/decision.ts'
import type { EditWrite } from './xmp/edit-merge.ts'
import type { Reversal, SidecarTrace } from './xmp/edit-take-back.ts'
import type { ReadSidecar } from './xmp/merge.ts'
import type { XmpPacket, XmpRefusal, XmpTime } from './xmp/model.ts'

import { FLAG_FIELDS, UNDECIDED } from './decision.ts'
import { embeddedSourceOf, embeddedXmpSource, replacingSidecarPath } from './embedded-xmp.ts'
import { parseFileName } from './file-name.ts'
import { foreignFields } from './foreign-fields.ts'
import { knownSidecar, NOT_FOUND, rememberSidecar } from './known-sidecars.ts'
import { isMemberSidecar } from './sidecars.ts'
import { holdsForeignData } from './stats-counts.ts'
import { withoutFields } from './undo-guard.ts'
import { pictureSidecarDecision, sidecarDecision, sidecarValues } from './xmp/decision.ts'
import { mergeEdit } from './xmp/edit-merge.ts'
import { takenBack } from './xmp/edit-take-back.ts'
import { startFromEmbedded } from './xmp/embedded-start.ts'
import { checkedSidecar, mergeDelta, mergeOrientation } from './xmp/merge.ts'
import { EMPTY_PACKET, XmpError, XmpSelfCheckError } from './xmp/model.ts'
import { readableXmp, readXmp } from './xmp/parse.ts'
import { sameBytes } from './xmp/same-bytes.ts'
import { serializeXmp } from './xmp/serialize.ts'
import { mergeTags, pictureTags, tagWrite } from './xmp/tags.ts'
import { sidecarTargets } from './xmp/targets.ts'

/** What the lookup endpoint answers for a sidecar other than its bytes (XMP-002). */
export type SidecarLookupFailure = 'notFound' | 'tooLarge' | 'notPermitted' | 'locked' | 'failed'

/** What the save endpoint answers for a sidecar it did not save (XMP-002). */
export type SidecarSaveFailure = 'notFound' | 'changed' | 'noSpace' | 'notPermitted' | 'locked' | 'failed'

/** The lookup endpoint's answer for one sidecar, or `unreachable` when its request failed and others did not (XMP-003.66). */
export type SidecarLookupAnswer =
	| { readonly result: 'read', readonly bytes: Uint8Array, readonly etag: string, readonly size: number, readonly mtime: number }
	| { readonly result: SidecarLookupFailure | typeof UNREACHABLE }

/** One sidecar to save: an existing one with the ETag and size read and whether darktable or digiKam wrote it, or a new one by path; either may carry its picture's counts (STATS-001) and the photos whose sidecar it is (XMP-003.45). */
export type SidecarSaveItem =
	| { readonly fileId: PictureId, readonly etag: string, readonly size: number, readonly bytes: Uint8Array, readonly foreign?: boolean, readonly counts?: StatsCounts, readonly members?: readonly PictureId[] }
	| { readonly path: string, readonly bytes: Uint8Array, readonly counts?: StatsCounts, readonly members?: readonly PictureId[] }

/** The save endpoint's answer for one sidecar; `recorded` names the members whose flag row took the new ETag, and `changed` for a new sidecar the file that holds its path. */
export type SidecarSaveAnswer =
	| { readonly result: 'saved', readonly fileId: PictureId, readonly etag: string, readonly size: number, readonly mtime: number, readonly recorded?: readonly PictureId[] }
	| { readonly result: SidecarSaveFailure, readonly fileId?: PictureId }

/** The answer for a sidecar the server saved. */
export const SAVED = 'saved'

/** The answer for a sidecar another program changed or created meanwhile. */
export const CHANGED = 'changed'

/** The reason of a sidecar whose request failed. */
export const UNREACHABLE = 'unreachable'

/** The reason of a sidecar an undo leaves, as another program changed the field since. */
export const CHANGED_ELSEWHERE = 'changedElsewhere'
/** The background delete holds the photo, so no sidecar is written beside it (DELETE-005.26). */
export const IN_TRASH_RUN = 'inTrashRun'

/** Why a sidecar was not read or written; `unreachable` when its request failed, `selfCheck` when the written bytes did not read back as merged; `changedElsewhere` when an undo met another program's value. */
export type SidecarFailureReason = XmpRefusal | SidecarLookupFailure | SidecarSaveFailure | typeof UNREACHABLE | 'selfCheck' | typeof CHANGED_ELSEWHERE | typeof IN_TRASH_RUN

/** A sidecar that could not be written, with its picture for a retry. */
export interface SidecarFailure {
	readonly path: string
	readonly picture: Picture<ListingEntry>
	readonly reason: SidecarFailureReason
	readonly tags?: TagChange
	readonly fields?: readonly DecisionField[]
	/** The values the sidecar keeps, which another program gave the fields an undo would reset (XMP-003.61). */
	readonly stated?: DecisionDelta
}

/** What a write changes in a picture's sidecars: at least one of a decision delta, the tag fields by a change, the orientation and the edit; `expected` holds what a sidecar must still state for an undo to reset it; with `takesBack`, saves latest first, an existing sidecar has those taken back instead of the edit written. */
export type SidecarEdit = { readonly expected?: DecisionDelta, readonly takesBack?: readonly Reversal[] } & SidecarFields

/** The fields of a write. */
type SidecarFields =
	| { readonly decision: DecisionDelta, readonly tags?: TagChange, readonly orientation?: number, readonly edit?: EditWrite }
	| { readonly decision?: DecisionDelta, readonly tags: TagChange, readonly orientation?: number, readonly edit?: EditWrite }
	| { readonly decision?: DecisionDelta, readonly tags?: TagChange, readonly orientation: number, readonly edit?: EditWrite }
	| { readonly decision?: DecisionDelta, readonly tags?: TagChange, readonly orientation?: number, readonly edit: EditWrite }

/** The fields of a write, any of them left out. */
type ChangedFields = { readonly [K in keyof SidecarFields]?: SidecarFields[K] | undefined }

/** A sidecar honeycomb knows: its file id and, while nobody else changed it, what honeycomb saved. */
export interface KnownSidecar extends Owned {
	readonly fileId: PictureId
	readonly saved: { readonly etag: string, readonly size: number, readonly mtime: number, readonly bytes: Uint8Array } | null
}

/** A sidecar save of a picture's write. */
export interface PlannedSave {
	readonly picture: Picture<ListingEntry>
	readonly path: string
	readonly item: SidecarSaveItem
	/** The bytes the write started from, null for a new sidecar. */
	readonly before: Uint8Array | null
}

/** A sidecar a save wrote, its picture, file id and new ETag, and whether the save created it. */
export interface SavedSidecar extends SavedEtag {
	readonly created: boolean
}

type Answers = ReadonlyMap<number, SidecarLookupAnswer>
/** The values other programs gave the sidecars. */
type Foreign = ReturnType<typeof foreignFields>
type Embedded = ReadonlyMap<number, EmbeddedXmpAnswer>
type Known = KnownBy<KnownSidecar>

/** The file ids of the picture's sidecars to read before a write: those honeycomb holds no bytes of. */
export function writeLookups(picture: Picture<ListingEntry>, known: Known, paths?: ReadonlySet<string>): number[] {
	return targetsOf(picture, known, paths).flatMap(({ fileId, saved }) => (saved === null && fileId !== null ? [fileId] : []))
}

/** The saves that write the edit to the picture's sidecars (to `paths` only, when given), and the sidecars that cannot be written; it needs the answer of the JPEG's embedded XMP while that counts, and `foreign` to tell another program's values from an undone step's. */
export function planSaves(picture: Picture<ListingEntry>, edit: SidecarEdit, known: Known, answers: Answers, time: XmpTime, paths?: ReadonlySet<string>, embedded: Embedded = new Map(), foreign: Foreign = foreignFields(() => undefined)) {
	const saves: PlannedSave[] = []
	const failed: SidecarFailure[] = []
	const targets = targetsOf(picture, known).map((target) => {
		const answer = target.saved === null && target.fileId !== null ? answers.get(target.fileId) : undefined
		return { ...target, answer, source: target.saved ?? (answer?.result === 'read' ? answer : null) }
	})
	const jpeg = embeddedXmpSource(picture, known)
	const inJpeg = jpeg === null ? undefined : embedded.get(jpeg.fileId)
	const inEmbedded = jpeg === null ? { packet: null } : embeddedSourceOf(inJpeg)
	const writable = targets.filter((target) => paths === undefined || paths.has(target.path))
	if ('failure' in inEmbedded) {
		return { saves, failed: writable.map(({ path }): SidecarFailure => ({ path, picture, reason: inEmbedded.failure })) }
	}
	const embeddedPackets = inEmbedded.packet === null ? [] : [inEmbedded.packet]
	const sources = targets.flatMap(({ path, source }) => (source === null ? [] : [sidecarBytes(picture, path, source)]))
	const stating = jpeg !== null && inJpeg?.result === 'read' ? [...sources, embeddedBytes(jpeg, inJpeg.bytes)] : sources
	const winner = pictureSidecarDecision(stating, isPair(picture)).winner
	const stated = winner?.decision ?? UNDECIDED
	const newest = stating.find(({ name }) => name === winner?.name)
	const statedOrientation = newest === undefined ? null : sidecarValues(readXmp(newest.bytes)).orientation
	const packets = [...targets.flatMap(({ source }) => (source === null ? [] : readableXmp(source.bytes) ?? [])), ...embeddedPackets]
	const editorFor = (fields: ChangedFields) => editorOf(fields, isPair(picture), packets, statedOrientation, inEmbedded.packet !== null)
	const { change, creates } = editorFor(edit)
	const embeddedPath = jpeg === null ? null : replacingSidecarPath(picture)
	// A new sidecar without tags keeps removed embedded tags removed (TAGS-002.19).
	const replacesEmbedded = edit.tags !== undefined && pictureTags(embeddedPackets).length > 0 ? embeddedPath : null
	// What an unread sidecar states is unknown, and a new one would hide it (EDIT-001.7).
	const mayCreate = edit.edit === undefined || targets.every(({ fileId, source }) => fileId === null || source !== null)
	const keepsDecision = edit.edit !== undefined && edit.decision === undefined
	const baseOf = (path: string) => (path === embeddedPath && inEmbedded.packet !== null && !keepsDecision ? sidecarDecision(inEmbedded.packet, isPair(picture)) : stated)
	const startOf = (path: string) => (path === embeddedPath && inEmbedded.packet !== null ? startFromEmbedded(inEmbedded.packet, isPair(picture)) : EMPTY_PACKET)
	const isTurnOfUndo = edit.takesBack?.some(({ to, turns }) => turns && to.orientation === edit.orientation) === true
	const written = (path: string, sidecar: ReadSidecar, own: SidecarEdit): Uint8Array => {
		if (edit.takesBack === undefined) {
			return checkedSidecar(editorFor(own).change(sidecar.packet, null), isPair(picture), time, sidecar)
		}
		const undone = edit.takesBack.filter(({ trace }) => trace.path === path).reduce((current, reversal) => takenBack(current, reversal, isPair(picture), time), sidecar)
		const { change: changeBeside } = editorFor({ ...own, edit: undefined, orientation: isTurnOfUndo ? undefined : own.orientation })
		return checkedSidecar(changeBeside(undone.packet, null), isPair(picture), time, undone)
	}
	for (const { path, fileId, answer, source } of writable) {
		if (fileId !== null && source === null) {
			failed.push({ path, picture, reason: (answer?.result ?? 'unreachable') as SidecarFailureReason })
			continue
		}
		// A failed save may have created it: a save to its path answers with the file that is there.
		const mayExist = fileId === null && edit.takesBack?.some(({ trace }) => trace.path === path && trace.isUnsure === true) === true
		if (mayExist && !mayCreate) {
			failed.push({ path, picture, reason: failed.at(-1)?.reason ?? UNREACHABLE })
			continue
		}
		if (fileId === null && !mayExist && (!mayCreate || (!creates && path !== replacesEmbedded))) {
			continue
		}
		try {
			const packet = source === null ? startOf(path) : readXmp(source.bytes)
			const states = sidecarDecision(packet, isPair(picture))
			if (source !== null && fileId !== null) {
				foreign.met(fileId, source === answer ? source.etag : null, states)
			}
			const elsewhere = fileId === null ? {} : foreign.spared(fileId, edit.expected ?? {}, edit.decision ?? {}, states)
			const spares = Object.keys(elsewhere).length > 0
			if (spares) {
				failed.push({ path, picture, reason: CHANGED_ELSEWHERE, stated: elsewhere })
			}
			const bytes = source === null
				? checkedSidecar(change(packet, baseOf(path)), isPair(picture), time)
				: written(path, { bytes: source.bytes, packet }, spares ? { ...edit, decision: withoutFields(edit.decision ?? {}, elsewhere) } : edit)
			if (source !== null && (sameBytes(bytes, source.bytes) || sameBytes(bytes, serializeXmp(packet, time)))) {
				continue
			}
			saves.push({ picture, path, before: source?.bytes ?? null, item: fileId === null || source === null ? { path, bytes } : { fileId, etag: source.etag, size: source.size, bytes, foreign: holdsForeignData(packet) } })
		} catch (error) {
			if (error instanceof XmpSelfCheckError) {
				failed.push({ path, picture, reason: 'selfCheck' })
				continue
			}
			if (!(error instanceof XmpError)) {
				throw error
			}
			failed.push({ path, picture, reason: error.reason })
		}
	}
	return { saves, failed }
}

/** What the save answers mean: the sidecars now known, the failed ones, and those whose file changed or appeared meanwhile; `null` answers a failed request. */
export function applySaves(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[] | null, before: Known) {
	const known = new Map(before)
	const failed: SidecarFailure[] = []
	const changed: PlannedSave[] = []
	saves.forEach((save, index) => {
		const answer = answers?.[index]
		const fileId = 'fileId' in save.item ? save.item.fileId : answer?.result === CHANGED ? answer.fileId : undefined
		if (answer?.result === SAVED) {
			rememberSidecar(known, save.picture, save.path, { fileId: answer.fileId, saved: { etag: answer.etag, size: answer.size, mtime: answer.mtime, bytes: save.item.bytes } })
			return
		}
		if (fileId === undefined || answer?.result === NOT_FOUND) {
			known.delete(save.path)
		} else {
			rememberSidecar(known, save.picture, save.path, { fileId, saved: null })
		}
		if (answer?.result === CHANGED && fileId !== undefined) {
			changed.push(save)
		} else {
			failed.push({ path: save.path, picture: save.picture, reason: answer?.result ?? 'unreachable' })
		}
	})
	return { known, failed, changed }
}

/** The paths a write goes to, each with its file id when it exists and what honeycomb saved there. */
export function targetsOf(picture: Picture<ListingEntry>, known: Known, paths?: ReadonlySet<string>) {
	const { existing, created } = sidecarTargets(picture)
	const targets = [...existing.map((entry) => ({ path: entry.path, fileId: entry.fileId as number | null })), ...created.map((path) => ({ path, fileId: null }))]
	return targets
		.filter(({ path }) => paths === undefined || paths.has(path))
		.map(({ path, fileId }) => {
			const own = knownSidecar(picture, path, known)
			return { path, fileId: own?.fileId ?? fileId, saved: own?.saved ?? null }
		})
}

/** How the write changes a sidecar, a new one (with a `base`) starting from that decision, and whether it creates missing ones: a decision does as `createsFor` says; a tag change applies to the union of the sources read, and creates them only while tags are left; an edit only while it writes a property. A sidecar created with an edit also takes the picture's tags and orientation, as the newest sidecar decides what the picture shows; so does the RAW's created beside a JPEG with embedded XMP (`hidesEmbedded`) with its decision and orientation. */
function editorOf(write: ChangedFields, pair: boolean, sources: readonly XmpPacket[], statedOrientation: number | null, hidesEmbedded: boolean): { change: (packet: XmpPacket, base: Decision | null) => XmpPacket, creates: boolean } {
	const { decision, tags, orientation, edit } = write
	const changedTags = tags === undefined ? null : tagWrite(sources, tags)
	const orientationOnly = !hidesEmbedded && orientation !== undefined && decision === undefined && changedTags === null && edit === undefined
	const decide = (packet: XmpPacket, base: Decision | null) => (base !== null ? mergeDelta(packet, decision ?? {}, pair, base) : (decision === undefined ? packet : mergeDelta(packet, decision, pair)))
	const change = (packet: XmpPacket, base: Decision | null) => {
		const takesOver = edit !== undefined && base !== null
		const newTags = changedTags ?? (takesOver ? tagWrite(sources, { added: [], removed: [] }) : null)
		const repeatsTurn = takesOver || (hidesEmbedded && base !== null && packet.properties.size === 0)
		const newOrientation = orientation ?? (repeatsTurn ? statedOrientation : null)
		const decided = orientationOnly ? packet : decide(packet, base)
		const tagged = newTags === null ? decided : mergeTags(decided, newTags)
		const oriented = newOrientation === null ? tagged : mergeOrientation(tagged, newOrientation)
		return edit === undefined ? oriented : mergeEdit(oriented, edit)
	}
	const creates = (decision !== undefined && createsFor(decision, pair))
		|| (changedTags !== null && changedTags.tags.length > 0)
		|| orientation !== undefined
		|| (edit !== undefined && mergeEdit(EMPTY_PACKET, edit).properties.size > 0)
	return { change, creates }
}

/** The answer for a sidecar the server failed on or did not answer for in time, which it may have written. */
const SAVE_FAILED: SidecarSaveFailure = 'failed'

/** What the saves did to each picture's sidecars; one the server refused did nothing, one that failed or has no answer may have. */
export function sidecarTraces(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[] | null): ReadonlyMap<Picture<ListingEntry>, readonly SidecarTrace[]> {
	const traces = new Map<Picture<ListingEntry>, readonly SidecarTrace[]>()
	saves.forEach(({ picture, path, before, item }, index) => {
		const result = answers?.[index]?.result
		const isUnsure = answers === null || result === SAVE_FAILED
		if (isUnsure || result === SAVED) {
			traces.set(picture, [...(traces.get(picture) ?? []), { path, before, after: item.bytes, ...(isUnsure ? { isUnsure } : {}) }])
		}
	})
	return traces
}

/** Whether the write changes nothing but the edit. */
export function isEditAlone({ decision, tags, orientation, edit }: SidecarEdit): boolean {
	return edit !== undefined && decision === undefined && tags === undefined && orientation === undefined
}

/** Whether a decision delta creates missing sidecars: one with a field beyond the flag's always does, a flag-only one while the picture ends flagged or kept (XMP-003.43). */
function createsFor(decision: DecisionDelta, pair: boolean): boolean {
	const flagOnly = Object.keys(decision).every((field) => FLAG_FIELDS.includes(field as DecisionField))
	return !flagOnly || (decision.flag !== undefined && decision.flag !== 'unflagged') || (pair && decision.keepRaw === true)
}

/** A sidecar of the picture as the reading rules take it. */
function sidecarBytes(picture: Picture<ListingEntry>, path: string, { mtime, bytes }: { readonly mtime: number, readonly bytes: Uint8Array }): SidecarBytes {
	return { name: path, mtime, ofRaw: isRawSidecar(picture, path), bytes }
}

/** Whether the sidecar at the path is the picture's RAW member's, which wins a tie. */
export function isRawSidecar(picture: Picture<ListingEntry>, path: string): boolean {
	const rawName = picture.raw === null ? null : parseFileName(picture.raw.path).name
	return rawName !== null && isMemberSidecar(parseFileName(path), rawName)
}

/** The JPEG's embedded XMP as the reading rules take it: the JPEG's own sidecar, at the JPEG's modification time. */
function embeddedBytes(jpeg: ListingEntry, bytes: Uint8Array): SidecarBytes {
	return { name: jpeg.path, mtime: jpeg.mtime, ofRaw: false, bytes }
}

/** Whether the picture is a pair. */
export function isPair(picture: Picture<ListingEntry>): boolean {
	return picture.raw !== null && picture.rendered !== null
}

/** The sidecars the answers say were saved; one saved without a file id was created. */
export function savedSidecars(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[]): SavedSidecar[] {
	return saves.flatMap(({ picture, path, item }, index) => {
		const answer = answers[index]
		return answer?.result === SAVED ? [{ picture, path, created: !('fileId' in item), fileId: answer.fileId, etag: answer.etag, ...(answer.recorded === undefined ? {} : { recorded: answer.recorded }) }] : []
	})
}
