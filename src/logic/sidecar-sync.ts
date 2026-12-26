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
import type { XmpPacket, XmpRefusal, XmpTime } from './xmp/model.ts'

import { FLAG_FIELDS, UNDECIDED } from './decision.ts'
import { embeddedSidecarPath, embeddedSourceOf, embeddedXmpSource } from './embedded-xmp.ts'
import { parseFileName } from './file-name.ts'
import { knownSidecar, rememberSidecar } from './known-sidecars.ts'
import { isMemberSidecar } from './sidecars.ts'
import { holdsForeignData } from './stats-counts.ts'
import { changedElsewhere, withoutFields } from './undo-guard.ts'
import { pictureSidecarDecision, sidecarDecision, sidecarValues } from './xmp/decision.ts'
import { mergeEdit } from './xmp/edit-merge.ts'
import { checkedSidecar, mergeDelta, mergeOrientation } from './xmp/merge.ts'
import { EMPTY_PACKET, XmpError, XmpSelfCheckError } from './xmp/model.ts'
import { readableXmp, readXmp } from './xmp/parse.ts'
import { serializeXmp } from './xmp/serialize.ts'
import { mergeTags, pictureTags, tagWrite } from './xmp/tags.ts'
import { sidecarTargets } from './xmp/targets.ts'

/** What the lookup endpoint answers for a sidecar other than its bytes (XMP-002). */
export type SidecarLookupFailure = 'notFound' | 'tooLarge' | 'notPermitted' | 'locked' | 'failed'

/** What the save endpoint answers for a sidecar it did not save (XMP-002). */
export type SidecarSaveFailure = 'notFound' | 'changed' | 'noSpace' | 'notPermitted' | 'locked' | 'failed'

/** The lookup endpoint's answer for one sidecar. */
export type SidecarLookupAnswer
	= | { readonly result: 'read', readonly bytes: Uint8Array, readonly etag: string, readonly size: number, readonly mtime: number }
		| { readonly result: SidecarLookupFailure }

/** One sidecar to save: an existing one with the ETag and size read and whether darktable or digiKam wrote it, or a new one by path; either may carry its picture's counts (STATS-001) and the photos whose sidecar it is (XMP-003.45). */
export type SidecarSaveItem
	= | { readonly fileId: PictureId, readonly etag: string, readonly size: number, readonly bytes: Uint8Array, readonly foreign?: boolean, readonly counts?: StatsCounts, readonly members?: readonly PictureId[] }
		| { readonly path: string, readonly bytes: Uint8Array, readonly counts?: StatsCounts, readonly members?: readonly PictureId[] }

/** The save endpoint's answer for one sidecar; `recorded` names the members whose flag row took the new ETag. */
export type SidecarSaveAnswer
	= | { readonly result: 'saved', readonly fileId: PictureId, readonly etag: string, readonly size: number, readonly mtime: number, readonly recorded?: readonly PictureId[] }
		| { readonly result: SidecarSaveFailure }

/** The reason of a sidecar whose request failed. */
export const UNREACHABLE = 'unreachable'

/** The reason of a sidecar an undo leaves, as another program changed the field since. */
export const CHANGED_ELSEWHERE = 'changedElsewhere'

/** Why a sidecar was not read or written; `unreachable` when its request failed, `selfCheck` when the written bytes did not read back as merged; `changedElsewhere` when an undo met another program's value. */
export type SidecarFailureReason = XmpRefusal | SidecarLookupFailure | SidecarSaveFailure | typeof UNREACHABLE | 'selfCheck' | typeof CHANGED_ELSEWHERE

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

/** What a write changes in a picture's sidecars: at least one of a decision delta, the tag fields by a change, the orientation and the edit; `expected` holds what a sidecar must still state for an undo to reset it. */
export type SidecarEdit = SidecarChange & { readonly expected?: DecisionDelta }

type SidecarChange
	= | { readonly decision: DecisionDelta, readonly tags?: TagChange, readonly orientation?: number, readonly edit?: EditWrite }
		| { readonly decision?: DecisionDelta, readonly tags: TagChange, readonly orientation?: number, readonly edit?: EditWrite }
		| { readonly decision?: DecisionDelta, readonly tags?: TagChange, readonly orientation: number, readonly edit?: EditWrite }
		| { readonly decision?: DecisionDelta, readonly tags?: TagChange, readonly orientation?: number, readonly edit: EditWrite }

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
}

/** A sidecar a save wrote, its picture, file id and new ETag, and whether the save created it. */
export interface SavedSidecar extends SavedEtag {
	readonly created: boolean
}

type Answers = ReadonlyMap<number, SidecarLookupAnswer>
/** The ETag of each sidecar as honeycomb last read or saved it, by file id. */
type KnownEtags = ReadonlyMap<number, { readonly etag: string }>
type Embedded = ReadonlyMap<number, EmbeddedXmpAnswer>
type Known = KnownBy<KnownSidecar>

/** The file ids of the picture's sidecars to read before a write: those honeycomb holds no bytes of. */
export function writeLookups(picture: Picture<ListingEntry>, known: Known, paths?: ReadonlySet<string>): number[] {
	return targetsOf(picture, known, paths).flatMap(({ fileId, saved }) => (saved === null && fileId !== null ? [fileId] : []))
}

/** The saves that write the edit to the picture's sidecars (to `paths` only, when given), and the sidecars that cannot be written; it needs the answer of the JPEG's embedded XMP while that counts, and the known ETags to tell another program's change from an undo's step. */
export function planSaves(picture: Picture<ListingEntry>, edit: SidecarEdit, known: Known, answers: Answers, time: XmpTime, paths?: ReadonlySet<string>, embedded: Embedded = new Map(), rows: KnownEtags = new Map()) {
	const saves: PlannedSave[] = []
	const failed: SidecarFailure[] = []
	const targets = targetsOf(picture, known).map((target) => {
		const answer = target.saved === null && target.fileId !== null ? answers.get(target.fileId) : undefined
		return { ...target, answer, source: target.saved ?? (answer?.result === 'read' ? answer : null) }
	})
	const jpeg = embeddedXmpSource(picture, known)
	const inJpeg = jpeg === null ? undefined : embedded.get(jpeg.fileId)
	const inEmbedded = jpeg === null ? { packet: null } : embeddedSourceOf(inJpeg)
	const written = targets.filter((target) => paths === undefined || paths.has(target.path))
	if ('failure' in inEmbedded) {
		return { saves, failed: written.map(({ path }): SidecarFailure => ({ path, picture, reason: inEmbedded.failure })) }
	}
	const embeddedPackets = inEmbedded.packet === null ? [] : [inEmbedded.packet]
	const sources = targets.flatMap(({ path, source }) => (source === null ? [] : [sidecarBytes(picture, path, source)]))
	const stating = jpeg !== null && inJpeg?.result === 'read' ? [...sources, embeddedBytes(jpeg, inJpeg.bytes)] : sources
	const winner = pictureSidecarDecision(stating, isPair(picture)).winner
	const stated = winner?.decision ?? UNDECIDED
	const newest = stating.find(({ name }) => name === winner?.name)
	const statedOrientation = newest === undefined ? null : sidecarValues(readXmp(newest.bytes)).orientation
	const packets = [...targets.flatMap(({ source }) => (source === null ? [] : readableXmp(source.bytes) ?? [])), ...embeddedPackets]
	const { change, creates } = editorOf(edit, isPair(picture), packets, statedOrientation)
	const embeddedPath = jpeg === null ? null : embeddedSidecarPath(jpeg)
	// A JPEG sidecar without tags keeps removed embedded tags removed (TAGS-002.19).
	const replacesEmbedded = !isEditAlone(edit) && pictureTags(embeddedPackets).length > 0 ? embeddedPath : null
	// What an unread sidecar states is unknown, and a new one would hide it (EDIT-001.7).
	const mayCreate = edit.edit === undefined || targets.every(({ fileId, source }) => fileId === null || source !== null)
	const keepsDecision = edit.edit !== undefined && edit.decision === undefined
	const baseOf = (path: string) => (path === embeddedPath && inEmbedded.packet !== null && !keepsDecision ? sidecarDecision(inEmbedded.packet, isPair(picture)) : stated)
	for (const { path, fileId, answer, source } of written) {
		if (fileId !== null && source === null) {
			failed.push({ path, picture, reason: (answer?.result ?? 'unreachable') as SidecarFailureReason })
			continue
		}
		if (fileId === null && (!mayCreate || (!creates && path !== replacesEmbedded))) {
			continue
		}
		try {
			const packet = source === null ? EMPTY_PACKET : readXmp(source.bytes)
			const elsewhere = source !== null && source === answer && isChangedSince(source.etag, fileId, rows) ? changedElsewhere(edit.expected ?? {}, edit.decision ?? {}, sidecarDecision(packet, isPair(picture))) : {}
			const spares = Object.keys(elsewhere).length > 0
			if (spares) {
				failed.push({ path, picture, reason: CHANGED_ELSEWHERE, stated: elsewhere })
			}
			const merge = spares ? editorOf({ ...edit, decision: withoutFields(edit.decision ?? {}, elsewhere) }, isPair(picture), packets, statedOrientation).change : change
			const bytes = checkedSidecar(merge(packet, source === null ? baseOf(path) : null), isPair(picture), time, source === null ? null : { bytes: source.bytes, packet })
			if (source !== null && (sameBytes(bytes, source.bytes) || sameBytes(bytes, serializeXmp(packet, time)))) {
				continue
			}
			saves.push({ picture, path, item: fileId === null || source === null ? { path, bytes } : { fileId, etag: source.etag, size: source.size, bytes, foreign: holdsForeignData(packet) } })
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

/** Whether the sidecar just read is another version than honeycomb last read or saved. */
function isChangedSince(etag: string, fileId: number | null, rows: KnownEtags): boolean {
	const row = fileId === null ? undefined : rows.get(fileId)
	return row !== undefined && etag !== row.etag
}

/** What the save answers mean: the sidecars now known, the failed ones, and the existing ones that changed meanwhile; `null` answers a failed request. */
export function applySaves(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[] | null, before: Known) {
	const known = new Map(before)
	const failed: SidecarFailure[] = []
	const changed: PlannedSave[] = []
	saves.forEach((save, index) => {
		const answer = answers?.[index]
		const fileId = 'fileId' in save.item ? save.item.fileId : null
		if (answer?.result === 'saved') {
			rememberSidecar(known, save.picture, save.path, { fileId: answer.fileId, saved: { etag: answer.etag, size: answer.size, mtime: answer.mtime, bytes: save.item.bytes } })
			return
		}
		if (fileId === null || answer?.result === 'notFound') {
			known.delete(save.path)
		} else {
			rememberSidecar(known, save.picture, save.path, { fileId, saved: null })
		}
		if (answer?.result === 'changed' && fileId !== null) {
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

/** How the write changes a sidecar, a new one (with a `base`) starting from that decision, and whether it creates missing ones: a decision does as `createsFor` says; a tag change applies to the union of the sources read, and creates them only while tags are left; an edit only while it writes a property. A sidecar created with an edit also takes the picture's tags and orientation, as the newest sidecar decides what the picture shows. */
function editorOf(write: SidecarEdit, pair: boolean, sources: readonly XmpPacket[], statedOrientation: number | null): { change: (packet: XmpPacket, base: Decision | null) => XmpPacket, creates: boolean } {
	const { decision, tags, orientation, edit } = write
	const changedTags = tags === undefined ? null : tagWrite(sources, tags)
	const orientationOnly = orientation !== undefined && decision === undefined && changedTags === null && edit === undefined
	const decide = (packet: XmpPacket, base: Decision | null) => (base !== null ? mergeDelta(packet, decision ?? {}, pair, base) : (decision === undefined ? packet : mergeDelta(packet, decision, pair)))
	const change = (packet: XmpPacket, base: Decision | null) => {
		const takesOver = edit !== undefined && base !== null
		const newTags = changedTags ?? (takesOver ? tagWrite(sources, { added: [], removed: [] }) : null)
		const newOrientation = orientation ?? (takesOver ? statedOrientation : null)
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

/** Whether the two byte arrays hold the same bytes. */
function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
	return left.length === right.length && left.every((byte, index) => byte === right[index])
}

/** Whether the picture is a pair. */
export function isPair(picture: Picture<ListingEntry>): boolean {
	return picture.raw !== null && picture.rendered !== null
}

/** The sidecars the answers say were saved; one saved without a file id was created. */
export function savedSidecars(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[]): SavedSidecar[] {
	return saves.flatMap(({ picture, path, item }, index) => {
		const answer = answers[index]
		return answer?.result === 'saved' ? [{ picture, path, created: !('fileId' in item), fileId: answer.fileId, etag: answer.etag, ...(answer.recorded === undefined ? {} : { recorded: answer.recorded }) }] : []
	})
}
