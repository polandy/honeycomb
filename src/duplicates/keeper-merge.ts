// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagAnswer, FlagItem } from '../cull/flags-api.ts'
import type { DecisionDelta } from '../logic/decision.ts'
import type { KeeperMerge } from '../logic/duplicates-merge.ts'
import type { DuplicateCopy, DuplicateFile, DuplicateGroup } from '../logic/duplicates.ts'
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarEdit, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'
import type { XmpPacket, XmpTime } from '../logic/xmp/model.ts'

import { statedCopy } from '../logic/duplicates-merge.ts'
import { FILE_ROLE } from '../logic/duplicates.ts'
import { embeddedSourceOf, embeddedXmpSource } from '../logic/embedded-xmp.ts'
import { parseFileName } from '../logic/file-name.ts'
import { planSaves } from '../logic/sidecar-sync.ts'
import { XmpError } from '../logic/xmp/model.ts'
import { readXmp } from '../logic/xmp/parse.ts'
import { logger } from '../shared/logger.ts'

/** The server calls the merge writes through. */
export interface KeeperMergeApi {
	readonly lookupSidecars: (fileIds: readonly number[]) => Promise<SidecarLookupAnswer[]>
	readonly lookupEmbeddedXmp: (fileIds: readonly number[]) => Promise<EmbeddedXmpAnswer[]>
	readonly saveSidecars: (items: readonly SidecarSaveItem[]) => Promise<SidecarSaveAnswer[]>
	readonly saveFlags: (items: readonly FlagItem[]) => Promise<FlagAnswer>
	readonly now: () => XmpTime
}

/** Thrown when the merge could not be written whole; the group's copies stay (DUPLICATES-006.3). */
export class MergeFailedError extends Error {}

const JPEG_EXTENSIONS = new Set(['jpg', 'jpeg'])

/** A listing entry of one file of the copy, with only what the sidecar planning reads. */
function entryOf(copy: DuplicateCopy, file: DuplicateFile): ListingEntry {
	const path = `/${copy.folder}/${file.name}`
	const jpeg = JPEG_EXTENSIONS.has(parseFileName(path).extension.toLowerCase())
	return {
		fileId: file.fileId,
		path,
		mtime: 0,
		mime: jpeg ? 'image/jpeg' : 'image/x-raw',
		captureTime: copy.captureTime,
		orientation: null,
		width: copy.width,
		height: copy.height,
		camera: copy.camera,
		flag: null,
		keepRaw: null,
		flagUpdated: null,
		size: file.size,
		etag: file.etag,
		visualHash: null,
		quality: null,
		exposure: null,
		sidecarEtag: null,
	}
}

/** The keeper copy as a picture of its folder: its RAW, its rendered file and its sidecars. */
export function keeperPicture(copy: DuplicateCopy): Picture<ListingEntry> {
	const of = (role: DuplicateFile['role']) => copy.files.filter((file) => file.role === role).map((file) => entryOf(copy, file))
	const raw = of('raw')[0] ?? null
	const rendered = of('rendered')[0] ?? null
	const lead = rendered ?? raw
	if (lead === null) {
		throw new MergeFailedError(`The copy ${copy.lead} has no photo file`)
	}
	const members = raw !== null && rendered !== null ? { raw, rendered } : raw !== null ? { raw, rendered: null } : { raw: null, rendered: lead }
	return { ...members, folder: `/${copy.folder}`, baseName: parseFileName(lead.path).baseName, sidecars: of('sidecar'), ambiguous: false }
}

/** The metadata files of a copy as the server answered them, by file id. */
interface MetadataAnswers {
	readonly sidecars: ReadonlyMap<number, SidecarLookupAnswer>
	readonly embedded: ReadonlyMap<number, EmbeddedXmpAnswer>
}

/** The answers of `lookup` by file id; no request for no file. */
async function answersById<T>(ids: readonly number[], lookup: (ids: readonly number[]) => Promise<T[]>): Promise<Map<number, T>> {
	return new Map(ids.length === 0 ? [] : (await lookup(ids)).map((answer, index) => [ids[index]!, answer] as const))
}

/** The XMP the copy's sidecars and, while it counts, its JPEG hold; throws when one cannot be read. */
function packetsOf(copy: DuplicateCopy, { sidecars, embedded }: MetadataAnswers): XmpPacket[] {
	const picture = keeperPicture(copy)
	const packets = picture.sidecars.map(({ fileId, path }) => {
		const answer = sidecars.get(fileId)
		if (answer === undefined || !('bytes' in answer)) {
			throw new MergeFailedError(`The sidecar ${path} could not be read: ${answer?.result}`)
		}
		return readXmp(answer.bytes)
	})
	const jpeg = embeddedXmpSource(picture)
	const source = jpeg === null ? { packet: null } : embeddedSourceOf(embedded.get(jpeg.fileId))
	if ('failure' in source) {
		throw new MergeFailedError(`The embedded XMP of ${jpeg?.path} could not be read: ${source.failure}`)
	}
	return source.packet === null ? packets : [...packets, source.packet]
}

/** The groups with what the files of every copy state now in place of what the listing knew; null for a group with a file that cannot be read (DUPLICATES-006.22, .23). */
export async function readGroups(api: Pick<KeeperMergeApi, 'lookupSidecars' | 'lookupEmbeddedXmp'>, groups: readonly DuplicateGroup[]): Promise<(DuplicateGroup | null)[]> {
	const copies = groups.flatMap((group) => group.copies).filter((copy) => copy.files.some((file) => file.role !== FILE_ROLE.SIDECAR))
	const jpegs = copies.map((copy) => embeddedXmpSource(keeperPicture(copy))).filter((jpeg) => jpeg !== null)
	const sidecars = await answersById(copies.flatMap((copy) => copy.files.filter((file) => file.role === FILE_ROLE.SIDECAR).map((file) => file.fileId)), api.lookupSidecars)
	const embedded = await answersById(jpegs.map((jpeg) => jpeg.fileId), api.lookupEmbeddedXmp)
	return groups.map((group) => {
		try {
			return { ...group, copies: group.copies.map((copy) => statedCopy(copy, packetsOf(copy, { sidecars, embedded }))) }
		} catch (error) {
			if (!(error instanceof MergeFailedError || error instanceof XmpError)) {
				throw error
			}
			logger.warn('The metadata of a duplicate group could not be read', { error, group: group.id })
			return null
		}
	})
}

/** What the sidecars get: the merge, without flag and Keep RAW unless those are written to XMP; null when nothing. */
function sidecarEdit(merge: KeeperMerge, writeFlagsToXmp: boolean): SidecarEdit | null {
	const { flag: _flag, keepRaw: _keepRaw, ...rest } = merge.decision
	const decision: DecisionDelta = writeFlagsToXmp ? merge.decision : rest
	const tags = merge.tags.length > 0 ? { added: merge.tags, removed: [] } : undefined
	if (Object.keys(decision).length === 0) {
		return tags === undefined ? null : { tags }
	}
	return tags === undefined ? { decision } : { decision, tags }
}

/** Writes the sidecar part of the merge; throws when a sidecar cannot be read or written. */
async function writeSidecars(api: KeeperMergeApi, copy: DuplicateCopy, edit: SidecarEdit): Promise<void> {
	const picture = keeperPicture(copy)
	const ids = picture.sidecars.map((entry) => entry.fileId)
	const answers = await answersById(ids, api.lookupSidecars)
	const jpeg = embeddedXmpSource(picture)
	const embedded = new Map(jpeg === null ? [] : [[jpeg.fileId, (await api.lookupEmbeddedXmp([jpeg.fileId]))[0]!] as const])
	const { saves, failed } = planSaves(picture, edit, new Map(), answers, api.now(), undefined, embedded)
	if (failed.length > 0) {
		throw new MergeFailedError(`The sidecar ${failed[0]!.path} could not be read: ${failed[0]!.reason}`)
	}
	if (saves.length === 0) {
		return
	}
	const failure = (await api.saveSidecars(saves.map((save) => save.item))).find((answer) => answer.result !== 'saved')
	if (failure !== undefined) {
		throw new MergeFailedError(`A sidecar of ${picture.baseName} was not saved: ${failure.result}`)
	}
}

/** Writes the merge into the keeper: its sidecars first, then its flag rows (ADR 0040); throws `MergeFailedError` on any failure (DUPLICATES-006.2, .3). */
export async function writeKeeperMerge(api: KeeperMergeApi, copy: DuplicateCopy, merge: KeeperMerge, writeFlagsToXmp: boolean): Promise<void> {
	const edit = sidecarEdit(merge, writeFlagsToXmp)
	if (edit !== null) {
		await writeSidecars(api, copy, edit)
	}
	const { flag, keepRaw } = merge.decision
	if (flag === undefined && keepRaw === undefined) {
		return
	}
	const members = copy.files.filter((file) => file.role !== 'sidecar')
	const row = { flag: flag ?? (copy.flag === 'picked' || copy.flag === 'rejected' ? copy.flag : 'unflagged'), keepRaw: keepRaw ?? copy.keepRaw }
	const answer = await api.saveFlags(members.map((file) => ({ fileId: file.fileId, ...row })))
	if (answer.skipped.length > 0) {
		throw new MergeFailedError(`The flag of ${answer.skipped[0]!.fileId} was not saved: ${answer.skipped[0]!.reason}`)
	}
}
