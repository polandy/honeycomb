// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { KnownSidecar, SidecarLookupAnswer } from './sidecar-sync.ts'

import { parseFileName } from './file-name.ts'
import { pictureMembers } from './pairing.ts'
import { isMemberSidecar } from './sidecars.ts'

/** The answer for a sidecar whose file is gone. */
export const NOT_FOUND = 'notFound'

/** The file ids of the members a known sidecar belongs to. */
export interface Owned {
	readonly members: readonly PictureId[]
}

/** What honeycomb knows of saved sidecars, one entry per path (XMP-003.57). */
export type KnownBy<T extends Owned> = ReadonlyMap<string, T>

/** The members the sidecar at the path belongs to: the one it names, else every member, as a shared one has no single owner. */
function ownersOf(picture: Picture<ListingEntry>, path: string): PictureId[] {
	const members = pictureMembers(picture)
	const file = parseFileName(path)
	const named = members.filter((member) => isMemberSidecar(file, parseFileName(member.path).name))
	return (named.length > 0 ? named : members).map(({ fileId }) => fileId)
}

/** What is known of the picture's sidecar at the path. */
export function knownSidecar<T extends Owned>(picture: Picture<ListingEntry>, path: string, known: KnownBy<T>): T | undefined {
	const entry = known.get(path)
	return entry !== undefined && ownersOf(picture, path).some((fileId) => entry.members.includes(fileId)) ? entry : undefined
}

/** What is known with the saved bytes forgotten of each sidecar the pictures list under another ETag, as another program changed it (XMP-003.60); the same map when there is none. */
export function withoutOutdated(known: ReadonlyMap<string, KnownSidecar>, pictures: readonly Picture<ListingEntry>[]): ReadonlyMap<string, KnownSidecar> {
	const next = new Map(known)
	for (const picture of pictures) {
		for (const { path, fileId, etag } of picture.sidecars) {
			const held = knownSidecar(picture, path, known)
			if (held !== undefined && held.saved !== null && held.saved.etag !== etag) {
				next.set(path, { ...held, fileId, saved: null })
			}
		}
	}
	return [...next].every(([path, entry]) => entry === known.get(path)) ? known : next
}

/** What is known without the unlisted sidecars whose lookup found no file, so the next write creates them again; the same map when there is none. */
export function withoutVanished(known: ReadonlyMap<string, KnownSidecar>, pictures: readonly Picture<ListingEntry>[], answers: ReadonlyMap<number, SidecarLookupAnswer>): ReadonlyMap<string, KnownSidecar> {
	const listed = new Set(pictures.flatMap((picture) => picture.sidecars.map(({ path }) => path)))
	const kept = [...known].filter(([path, { fileId, saved }]) => listed.has(path) || saved !== null || answers.get(fileId)?.result !== NOT_FOUND)
	return kept.length === known.size ? known : new Map(kept)
}

/** Remembers the picture's sidecar at the path; members of the same file stay its owners while away. */
export function rememberSidecar(known: Map<string, KnownSidecar>, picture: Picture<ListingEntry>, path: string, value: Omit<KnownSidecar, 'members'>): void {
	const before = knownSidecar(picture, path, known)?.members ?? []
	known.set(path, { ...value, members: [...new Set([...before, ...ownersOf(picture, path)])] })
}
