// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { PlannedSave } from './sidecar-sync.ts'
import type { XmpCacheRow } from './xmp-cache.ts'

import { parseFileName } from './file-name.ts'
import { pictureMembers } from './pairing.ts'
import { isMemberSidecar } from './sidecars.ts'

/** A sidecar ETag to record on a member's row, or `recorded` there by the sidecar's save (ADR 0056). */
export interface SidecarEtagItem {
	readonly fileId: PictureId
	readonly sidecarEtag: string | null
	readonly recorded?: true
}

/** A sidecar a save wrote, with the picture, its file id and its new ETag. */
export interface SavedEtag {
	readonly picture: Picture<ListingEntry>
	readonly path: string
	readonly fileId: PictureId
	readonly etag: string
	/** The members whose row the save recorded the ETag on. */
	readonly recorded?: readonly PictureId[]
}

/** The member's sidecar among the paths: `<member file>.xmp`, else the picture's shared `<base>.xmp` (ADR 0056). */
function memberSidecar(picture: Picture<ListingEntry>, member: ListingEntry, paths: readonly string[]): string | undefined {
	const memberName = parseFileName(member.path).name
	const files = paths.map((path) => ({ path, file: parseFileName(path) }))
	return (files.find(({ file }) => isMemberSidecar(file, memberName)) ?? files.find(({ file }) => isMemberSidecar(file, picture.baseName)))?.path
}

/** Each member whose sidecar is among the saves, with its save (XMP-003.45). */
function memberSaves<S extends { readonly picture: Picture<ListingEntry>, readonly path: string }>(saves: readonly S[]): { member: ListingEntry, save: S }[] {
	const pictures = [...new Set(saves.map(({ picture }) => picture))]
	return pictures.flatMap((picture) => {
		const ofPicture = saves.filter((each) => each.picture === picture)
		const paths = [...picture.sidecars.map(({ path }) => path), ...ofPicture.map(({ path }) => path)]
		return pictureMembers(picture).flatMap((member) => {
			const path = memberSidecar(picture, member, paths)?.toLowerCase()
			const save = ofPicture.find((each) => each.path.toLowerCase() === path)
			return save === undefined ? [] : [{ member, save }]
		})
	})
}

/** The ETag each member's sidecar got from the saves, in one list (XMP-003.45). */
export function savedEtags<S extends SavedEtag>(saved: readonly S[]): SidecarEtagItem[] {
	return memberSaves(saved).map(({ member: { fileId }, save: { etag, recorded } }) => ({ fileId, sidecarEtag: etag, ...(recorded?.includes(fileId) === true ? { recorded: true as const } : {}) }))
}

/** The saves, each naming the members whose sidecar it writes, so the server records the new ETag with it, but for those whose ETag is withheld (XMP-003.45, .62). */
export function withMembers(saves: readonly PlannedSave[], isWithheld: (fileId: PictureId) => boolean = () => false): PlannedSave[] {
	const ofMembers = memberSaves(saves)
	return saves.map((each) => {
		const members = ofMembers.filter(({ member, save }) => save === each && !isWithheld(member.fileId)).map(({ member }) => member.fileId)
		return members.length === 0 ? each : { ...each, item: { ...each.item, members } }
	})
}

/** The listed ETag of each member's sidecar that the cache read in that version, by member file id (DECISIONS-001.41). */
export function readEtags(picture: Picture<ListingEntry>, rows: ReadonlyMap<number, XmpCacheRow>): Map<PictureId, string> {
	const etags = new Map<PictureId, string>()
	for (const member of pictureMembers(picture)) {
		const entry = memberSidecarEntry(picture, member)
		if (entry !== undefined && isReadNow(entry, rows)) {
			etags.set(member.fileId, entry.etag)
		}
	}
	return etags
}

/** Whether the cache read the sidecar in its listed version. */
export function isReadNow(entry: ListingEntry, rows: ReadonlyMap<number, XmpCacheRow>): boolean {
	const row = rows.get(entry.fileId)
	return row?.state === 'read' && row.etag === entry.etag
}

/** The listed sidecar of the member, if it has one. */
export function memberSidecarEntry(picture: Picture<ListingEntry>, member: ListingEntry): ListingEntry | undefined {
	const path = memberSidecar(picture, member, picture.sidecars.map((entry) => entry.path))
	return picture.sidecars.find((entry) => entry.path === path)
}
