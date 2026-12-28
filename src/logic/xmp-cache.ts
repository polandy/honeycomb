// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ColourLabel, Decision, Flag } from './decision.ts'
import type { EmbeddedXmpAnswer } from './embedded-xmp.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { PlannedSave, SidecarSaveAnswer } from './sidecar-sync.ts'
import type { Tag } from './tag.ts'
import type { SidecarValues } from './xmp/decision.ts'

import { sameDecision, UNDECIDED } from './decision.ts'
import { cachedEdit } from './edit/cached-edit.ts'
import { embeddedXmpSource, newerJpeg } from './embedded-xmp.ts'
import { isPair, isRawSidecar, SAVED } from './sidecar-sync.ts'
import { sortedTags, storableTags } from './tag.ts'
import { decisionOfValues, isNewer, isRatingOnlyReject, sidecarValues } from './xmp/decision.ts'
import { XmpError } from './xmp/model.ts'
import { readXmp } from './xmp/parse.ts'
import { pictureTags } from './xmp/tags.ts'
import { sidecarTargets } from './xmp/targets.ts'

/** The version of the reading rules, raised when a row gains a value (ADR 0032). */
export const XMP_READER = 4
/** The oldest reader whose rows state the same decision, orientation and tags, raised with a rule for one of them; reader 4 only added a sidecar's edit (XMP-006.15). */
const DECIDING_READER = 3

/** Whether a row holds a sidecar or a JPEG's embedded XMP. */
export type XmpCacheKind = 'sidecar' | 'embedded'

/** Every kind of row, in the order the cull reads their files. */
export const XMP_CACHE_KINDS: readonly XmpCacheKind[] = ['sidecar', 'embedded']

/** What the reader made of a source: read, refused, or no embedded XMP at all. */
export type XmpCacheState = 'read' | 'refused' | 'none'

/** One row of the XMP cache: what one source states, each value `null` where it states nothing (ADR 0032). */
export interface XmpCacheRow {
	readonly fileId: PictureId
	readonly kind: XmpCacheKind
	readonly etag: string
	readonly reader: number
	readonly state: XmpCacheState
	readonly reason: string | null
	readonly rating: number | null
	readonly flag: Flag | null
	readonly colourLabel: ColourLabel | null
	readonly keepRaw: boolean | null
	/** The EXIF orientation the source states, `null` where it states none (LOUPE-004.3). */
	readonly orientation: number | null
	/** The edit properties of a sidecar as JSON, `null` without an edit and for an embedded XMP (EDIT-001.16). */
	readonly edit: string | null
	readonly tags: Tag[] | null
}

/** A listed file whose XMP the cull reads: a sidecar, or a JPEG with its embedded XMP. */
export interface XmpCacheSource {
	readonly kind: XmpCacheKind
	readonly entry: ListingEntry
}

/** What a picture shows from its rows: its decision, its tags and the sources to warn about. */
export interface PictureXmpState {
	readonly decision: Decision
	/** The flag and Keep RAW the deciding source itself states, `null` where it states none (XMP-003.63). */
	readonly stated: Pick<SidecarValues, 'flag' | 'keepRaw'>
	readonly tags: Tag[]
	readonly warnings: { readonly fileId: number, readonly reason: string }[]
	/** Whether the decision rejects only through a sidecar's `xmp:Rating` -1. */
	readonly ratingOnlyReject: boolean
	/** Whether a newer JPEG's embedded decision contradicts a sidecar, which digiKam did not write (XMP-003.51). */
	readonly staleSidecar: boolean
	/** The orientation the newest read source states, `null` where it states none (LOUPE-004.3). */
	readonly orientation: number | null
	/** The cached edit of the newest read sidecar, `null` where it holds none (EDIT-001.16). */
	readonly edit: string | null
}

type Rows = ReadonlyMap<number, XmpCacheRow>
type LeftOut = (tag: Tag) => void
/** A source of a picture with its read row. */
type ReadSource = { readonly fileId: number, readonly path: string, readonly mtime: number, readonly ofRaw: boolean, readonly row: XmpCacheRow }

/** The kind of row that may hold an edit. */
const SIDECAR: XmpCacheKind = 'sidecar'
const NOTHING_STATED: SidecarValues = { rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null }

/** Each listed sidecar of the pictures and each JPEG whose embedded XMP counts, once. */
export function xmpCacheSources(pictures: readonly Picture<ListingEntry>[]): XmpCacheSource[] {
	const sources = new Map<number, XmpCacheSource>()
	for (const picture of pictures) {
		const jpeg = embeddedXmpSource(picture) ?? newerJpeg(picture)
		for (const source of [...sidecarTargets(picture).existing.map((entry) => ({ kind: 'sidecar' as const, entry })), ...(jpeg === null ? [] : [{ kind: 'embedded' as const, entry: jpeg }])]) {
			if (!sources.has(source.entry.fileId)) {
				sources.set(source.entry.fileId, source)
			}
		}
	}
	return [...sources.values()]
}

/** The sources without a row that states their decision: none, another kind or ETag, or a reader with other rules. */
export function staleSources(sources: readonly XmpCacheSource[], rows: Rows): XmpCacheSource[] {
	return sources.filter((source) => !isDecidedBy(source, rows.get(source.entry.fileId)))
}

/** The sidecars whose row states their decision but was read before rows held the edit (XMP-006.15). */
export function editlessSources(sources: readonly XmpCacheSource[], rows: Rows): XmpCacheSource[] {
	return sources.filter((source) => {
		const row = rows.get(source.entry.fileId)
		return source.kind === SIDECAR && isDecidedBy(source, row) && row.reader < XMP_READER
	})
}

/** Whether the row states the source's decision in its listed version. */
function isDecidedBy({ kind, entry }: XmpCacheSource, row: XmpCacheRow | undefined): row is XmpCacheRow {
	return row !== undefined && row.kind === kind && row.etag === entry.etag && row.reader >= DECIDING_READER && row.reader <= XMP_READER
}

/** The row of a sidecar read with the ETag; each tag the cache cannot hold goes to `onLeftOut` (TAGS-002.5). */
export function sidecarRow(fileId: PictureId, etag: string, bytes: Uint8Array, onLeftOut?: LeftOut): XmpCacheRow {
	return rowOf(fileId, 'sidecar', etag, bytes, onLeftOut)
}

/** The row of the JPEG's embedded XMP under the JPEG's ETag, or `null` when it was not read. */
export function embeddedRow(jpeg: ListingEntry, answer: EmbeddedXmpAnswer, onLeftOut?: LeftOut): XmpCacheRow | null {
	if (answer.result === 'read') {
		return rowOf(jpeg.fileId, 'embedded', jpeg.etag, answer.bytes, onLeftOut)
	}
	return answer.result === 'none' ? { ...emptyRow(jpeg.fileId, 'embedded', jpeg.etag), state: 'none' } : null
}

/** The picture's decision from its newest read source, a tie going to the RAW member's, and the union of its tags; none while the embedded XMP has no row (TAGS-002.17). */
export function pictureState(picture: Picture<ListingEntry>, rows: Rows): PictureXmpState {
	const jpeg = embeddedXmpSource(picture)
	const sources = [...sidecarTargets(picture).existing.map((entry) => ({ entry, ofRaw: isRawSidecar(picture, entry.path) })), ...(jpeg === null ? [] : [{ entry: jpeg, ofRaw: false }])]
	const read: ReadSource[] = []
	const warnings: { fileId: number, reason: string }[] = []
	for (const { entry, ofRaw } of sources) {
		const row = rows.get(entry.fileId)
		if (row?.state === 'read') {
			read.push({ fileId: entry.fileId, path: entry.path, mtime: entry.mtime, ofRaw, row })
		} else if (row?.state === 'refused') {
			warnings.push({ fileId: entry.fileId, reason: row.reason ?? 'refused' })
		}
	}
	const pair = isPair(picture)
	const best = newestOf(read)
	const decision = best === null ? UNDECIDED : decisionOfValues(best.row, pair)
	warnings.push(...read.filter(({ row }) => !sameDecision(decisionOfValues(row, pair), decision)).map(({ fileId }) => ({ fileId, reason: 'disagrees' })))
	const tags = jpeg !== null && !rows.has(jpeg.fileId) ? [] : sortedTags(read.flatMap(({ row }) => row.tags ?? []))
	const probe = newerJpeg(picture)
	const probed = probe === null ? undefined : rows.get(probe.fileId)
	const staleSidecar = probed?.state === 'read' && best !== null && !sameDecision(decisionOfValues(probed, pair), decision)
	return { decision, stated: { flag: best?.row.flag ?? null, keepRaw: best?.row.keepRaw ?? null }, tags, warnings, ratingOnlyReject: best !== null && decision.flag === 'rejected' && isRatingOnlyReject(best.row), staleSidecar, orientation: best?.row.orientation ?? null, edit: newestOf(read.filter(({ row }) => row.kind === SIDECAR))?.row.edit ?? null }
}

/** The newest of the read sources, a tie going to the RAW member's. */
function newestOf(read: readonly ReadSource[]): ReadSource | null {
	return read.reduce<ReadSource | null>((winner, candidate) => (winner === null || isNewer(candidate, winner) ? candidate : winner), null)
}

/** The row of a source's bytes: what it states, or refused with the reason. */
function rowOf(fileId: PictureId, kind: XmpCacheKind, etag: string, bytes: Uint8Array, onLeftOut?: LeftOut): XmpCacheRow {
	try {
		const packet = readXmp(bytes)
		const { kept, leftOut } = storableTags(pictureTags([packet]))
		leftOut.forEach((tag) => onLeftOut?.(tag))
		return { ...emptyRow(fileId, kind, etag), ...sidecarValues(packet), edit: kind === SIDECAR ? cachedEdit(packet) : null, tags: kept.length === 0 ? null : kept }
	} catch (error) {
		if (!(error instanceof XmpError)) {
			throw error
		}
		return { ...emptyRow(fileId, kind, etag), state: 'refused', reason: error.reason }
	}
}

/** A read row that states nothing. */
function emptyRow(fileId: PictureId, kind: XmpCacheKind, etag: string): XmpCacheRow {
	return { fileId, kind, etag, reader: XMP_READER, state: 'read', reason: null, ...NOTHING_STATED, edit: null, tags: null }
}

/** The cache row of each sidecar saved, once per file: what honeycomb wrote there (XMP-006.10). */
export function savedRows(saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[]): XmpCacheRow[] {
	const rows = new Map<number, XmpCacheRow>()
	saves.forEach(({ item }, index) => {
		const answer = answers[index]
		if (answer?.result === SAVED) {
			rows.set(answer.fileId, sidecarRow(answer.fileId, answer.etag, item.bytes))
		}
	})
	return [...rows.values()]
}
