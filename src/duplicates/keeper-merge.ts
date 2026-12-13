// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagAnswer, FlagItem } from '../cull/flags-api.ts'
import type { DecisionDelta } from '../logic/decision.ts'
import type { KeeperMerge } from '../logic/duplicates-merge.ts'
import type { DuplicateCopy, DuplicateFile } from '../logic/duplicates.ts'
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarEdit, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'
import type { XmpTime } from '../logic/xmp/model.ts'

import { embeddedXmpSource } from '../logic/embedded-xmp.ts'
import { parseFileName } from '../logic/file-name.ts'
import { planSaves } from '../logic/sidecar-sync.ts'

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
	const answers = new Map(ids.length === 0 ? [] : (await api.lookupSidecars(ids)).map((answer, index) => [ids[index]!, answer] as const))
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
