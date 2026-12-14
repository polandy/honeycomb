// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { TagTarget } from './tag-plan.ts'

import { memberIds, pairPictures } from '../logic/pairing.ts'

/** The listing of one folder, as the cull reads it. */
export type ListFolderEntries = (path: string, pairing: PairingSettings) => Promise<readonly ListingEntry[]>

const SEPARATOR = '/'

/**
 *
 */
function parentOf(path: string): string {
	const at = path.lastIndexOf(SEPARATOR)
	return at <= 0 ? SEPARATOR : path.slice(0, at)
}

/** The listed picture behind each target, from a fresh listing of its folder; a target the listing no longer holds has none (SELFOLDERS-004.9). */
export function pictureResolver(list: ListFolderEntries, pairing: () => PairingSettings) {
	return async (targets: readonly TagTarget[]): Promise<ReadonlyMap<number, Picture<ListingEntry>>> => {
		const folders = [...new Set(targets.map((target) => parentOf(target.path)))]
		const wanted = new Set(targets.map((target) => target.fileId))
		const found = new Map<number, Picture<ListingEntry>>()
		for (const folder of folders) {
			for (const picture of pairPictures(await list(folder, pairing()), pairing())) {
				memberIds(picture).filter((fileId) => wanted.has(fileId)).forEach((fileId) => found.set(fileId, picture))
			}
		}
		return found
	}
}
