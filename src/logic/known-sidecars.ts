// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'

import { parseFileName } from './file-name.ts'
import { pictureMembers } from './pairing.ts'
import { isMemberSidecar } from './sidecars.ts'

/** What honeycomb knows of saved sidecars, each by its member's file id and its path (XMP-003.57). */
export type KnownBy<T> = ReadonlyMap<string, T>

const keyOf = (fileId: PictureId, path: string) => `${fileId}:${path}`

/** The keys of the picture's sidecar at the path: of the member it names, else of every member, as a shared one has no single owner. */
function keysOf(picture: Picture<ListingEntry>, path: string): string[] {
	const members = pictureMembers(picture)
	const file = parseFileName(path)
	const named = members.filter((member) => isMemberSidecar(file, parseFileName(member.path).name))
	return (named.length > 0 ? named : members).map(({ fileId }) => keyOf(fileId, path))
}

/** What is known of the picture's sidecar at the path. */
export function knownSidecar<T>(picture: Picture<ListingEntry>, path: string, known: KnownBy<T>): T | undefined {
	const key = keysOf(picture, path).find((each) => known.has(each))
	return key === undefined ? undefined : known.get(key)
}

/** Remembers the picture's sidecar at the path. */
export function rememberSidecar<T>(known: Map<string, T>, picture: Picture<ListingEntry>, path: string, value: T): void {
	keysOf(picture, path).forEach((key) => known.set(key, value))
}

/** Forgets the picture's sidecar at the path. */
export function forgetSidecar<T>(known: Map<string, T>, picture: Picture<ListingEntry>, path: string): void {
	keysOf(picture, path).forEach((key) => known.delete(key))
}
