// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { TagTarget } from './tag-plan.ts'

import { isRecord } from '../api/core.ts'
import { parseFileName } from '../logic/file-name.ts'
import { memberIds, pairPictures } from '../logic/pairing.ts'
import { isMemberSidecar, SIDECAR_EXTENSION } from '../logic/sidecars.ts'

/** The listing of one folder, as the cull reads it. */
export type ListFolderEntries = (path: string, pairing: PairingSettings) => Promise<readonly ListingEntry[]>

/** Where the photos lie now, by file id; a photo that is gone has no place (SELFOLDERS-004.13). */
export type FindPlaces = (fileIds: readonly number[]) => Promise<ReadonlyMap<number, string>>

/** The listed picture of each target, by file id: null where its folder cannot be listed, none where the file is gone. */
export type FoundPictures = ReadonlyMap<number, Picture<ListingEntry> | null>

/** Looks the pictures of some targets up. */
export type LookUpPictures = (targets: readonly TagTarget[]) => Promise<FoundPictures>

const SEPARATOR = '/'
/** The answers that refuse one folder: outside the library roots, not readable, gone since. */
const REFUSED: readonly unknown[] = [400, 403, 404]

/** The folder a path lies in. */
function parentOf(path: string): string {
	const at = path.lastIndexOf(SEPARATOR)
	return at <= 0 ? SEPARATOR : path.slice(0, at)
}

/** Whether the server refused the folder itself, so the other folders still work. */
const isRefused = (error: unknown) => isRecord(error) && isRecord(error.response) && REFUSED.includes(error.response.status)

/** Whether the pairing knows the file's extension; the server finds the sidecar of no other photo (SELFOLDERS-005.14). */
export function isPairable(path: string, pairing: PairingSettings): boolean {
	const { extension } = parseFileName(path)
	return [...pairing.rawExtensions, ...pairing.renderedExtensions].some((listed) => listed.trim().replace(/^\./, '').toLowerCase() === extension)
}

/** A photo whose extension the pairing does not know, as a picture of its own with the sidecars named after it. */
function singleOf(entry: ListingEntry, entries: readonly ListingEntry[]): Picture<ListingEntry> {
	const { folder, name, baseName } = parseFileName(entry.path)
	const sidecars = entries.filter((one) => {
		const file = parseFileName(one.path)
		return file.extension === SIDECAR_EXTENSION && isMemberSidecar(file, name)
	})
	return { raw: null, rendered: entry, folder, baseName, sidecars, ambiguous: true }
}

/** Finds a folder's picture by the file id of a member; it answers null for every file where the folder cannot be listed. */
type FolderPictures = (fileId: number) => Picture<ListingEntry> | null

/** Finds the picture behind each target by its file id, in a listing of the folder it lies in now, whatever its extension; one lookup lists a folder once (SELFOLDERS-004.13). */
export function pictureResolver(places: FindPlaces, list: ListFolderEntries, pairing: () => PairingSettings): () => LookUpPictures {
	/** Lists a folder; a photo the pairing knows is found with its partner, any other alone. */
	async function listed(folder: string): Promise<FolderPictures> {
		try {
			const entries = await list(folder, pairing())
			const pictures = new Map<number, Picture<ListingEntry>>()
			for (const picture of pairPictures(entries, pairing())) {
				memberIds(picture).forEach((fileId) => pictures.set(fileId, picture))
			}
			return (fileId) => {
				const entry = entries.find((one) => one.fileId === fileId)
				return pictures.get(fileId) ?? (entry === undefined ? null : singleOf(entry, entries))
			}
		} catch (error) {
			if (isRefused(error)) {
				return () => null
			}
			throw error
		}
	}

	return () => {
		const folders = new Map<string, FolderPictures>()
		return async (targets) => {
			const found = new Map<number, Picture<ListingEntry> | null>()
			for (const [fileId, path] of await places([...new Set(targets.map((target) => target.fileId))])) {
				const folder = parentOf(path)
				const pictureOf = folders.get(folder) ?? await listed(folder)
				folders.set(folder, pictureOf)
				found.set(fileId, pictureOf(fileId))
			}
			return found
		}
	}
}
