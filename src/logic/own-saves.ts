// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { PlannedSave, SidecarSaveAnswer } from './sidecar-sync.ts'

import { pictureMembers } from './pairing.ts'
import { SIDECAR_EXTENSION } from './sidecars.ts'
import { sharedSidecarPath } from './xmp/targets.ts'

/** A sidecar as honeycomb last saved it. */
interface SavedState {
	readonly fileId: PictureId
	readonly etag: string
	readonly size: number
	readonly mtime: number
}

/** honeycomb's own sidecar saves: each by the file id and ETag it replaced, each new sidecar by the file id of each member it belongs to and its path. */
export interface OwnSaves {
	readonly replaced: ReadonlyMap<string, SavedState>
	readonly created: ReadonlyMap<string, SavedState>
}

/** No save yet. */
export const NO_OWN_SAVES: OwnSaves = { replaced: new Map(), created: new Map() }

/** Nextcloud's mime type for an extension it does not know, as the listing reports a sidecar. */
const SIDECAR_MIME = 'application/octet-stream'

const keyOf = (fileId: PictureId, etag: string) => `${fileId}:${etag}`
const sidecarPathOf = (member: ListingEntry) => `${member.path}.${SIDECAR_EXTENSION}`

/** The own saves with the saved answers added; a failed save or request adds nothing. */
export function recordSaves(own: OwnSaves, saves: readonly PlannedSave[], answers: readonly SidecarSaveAnswer[] | null): OwnSaves {
	const replaced = new Map(own.replaced)
	const created = new Map(own.created)
	saves.forEach(({ picture, path, item }, index) => {
		const answer = answers?.[index]
		if (answer?.result !== 'saved') {
			return
		}
		const state = { fileId: answer.fileId, etag: answer.etag, size: answer.size, mtime: answer.mtime }
		if ('fileId' in item) {
			replaced.set(keyOf(item.fileId, item.etag), state)
			return
		}
		// A new sidecar that is no member's own is the shared one, which belongs to every member.
		const members = pictureMembers(picture)
		const named = members.filter((entry) => sidecarPathOf(entry) === path)
		for (const member of named.length > 0 ? named : members) {
			created.set(keyOf(member.fileId, path), state)
		}
	})
	return { replaced, created }
}

/** The picture with each sidecar at honeycomb's last save since the listing, and the sidecars honeycomb created for its members; another program's change keeps the listed state (DELETE-002.17, .18). */
export function withOwnSaves(picture: Picture<ListingEntry>, own: OwnSaves): Picture<ListingEntry> {
	const listed = new Set(picture.sidecars.map((entry) => entry.path))
	const found = new Map<string, SavedState>()
	for (const member of pictureMembers(picture)) {
		for (const path of [sidecarPathOf(member), sharedSidecarPath(picture)]) {
			const state = listed.has(path) ? undefined : own.created.get(keyOf(member.fileId, path))
			if (state !== undefined) {
				found.set(path, state)
			}
		}
	}
	const made = [...found].map(([path, state]) => newEntry(path, state))
	const sidecars = [...picture.sidecars, ...made].map((entry) => lastSaved(entry, own))
	return made.length === 0 && sidecars.every((entry, index) => entry === picture.sidecars[index]) ? picture : { ...picture, sidecars }
}

/** The entry at the end of honeycomb's saves that started from it; a chain has at most one step per save. */
function lastSaved(entry: ListingEntry, own: OwnSaves): ListingEntry {
	let last = entry
	for (let step = 0; step < own.replaced.size; step++) {
		const state = own.replaced.get(keyOf(last.fileId, last.etag))
		if (state === undefined) {
			break
		}
		last = { ...last, etag: state.etag, size: state.size, mtime: state.mtime }
	}
	return last
}

/** A listing entry for a sidecar honeycomb created. */
function newEntry(path: string, { fileId, etag, size, mtime }: SavedState): ListingEntry {
	return { fileId, path, size, mtime, etag, mime: SIDECAR_MIME, captureTime: null, orientation: null, width: null, height: null, camera: null, visualHash: null, quality: null, exposure: null, flag: null, keepRaw: null, flagUpdated: null, sidecarEtag: null }
}
