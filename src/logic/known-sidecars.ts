// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { KnownSidecar } from './sidecar-sync.ts'

import { parseFileName } from './file-name.ts'
import { pictureMembers } from './pairing.ts'
import { isMemberSidecar } from './sidecars.ts'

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

/** Remembers the picture's sidecar at the path; members of the same file stay its owners while away. */
export function rememberSidecar(known: Map<string, KnownSidecar>, picture: Picture<ListingEntry>, path: string, value: Omit<KnownSidecar, 'members'>): void {
	const before = knownSidecar(picture, path, known)?.members ?? []
	known.set(path, { ...value, members: [...new Set([...before, ...ownersOf(picture, path)])] })
}
