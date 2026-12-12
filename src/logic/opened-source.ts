// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from './folder-set.ts'

import { folderSetKey } from './folder-set.ts'

/** What an opened source allows beside deciding; the Immich source allows none of it in Phase 1 (ADR 0041, IMMICH-002.17). */
export interface SourceCapabilities {
	readonly series: boolean
	readonly similarity: boolean
	readonly tags: boolean
	readonly delete: boolean
	readonly move: boolean
	readonly removeRaws: boolean
	readonly keepRaw: boolean
	readonly xmp: boolean
	/** Whether the originals may be downloaded (DOWNLOAD-001.13). */
	readonly download: boolean
	/** Whether photos may be rotated, which writes only their sidecars (LOUPE-004). */
	readonly rotate: boolean
}

/** The confirmed folders of a Nextcloud cull. */
export interface FolderSource {
	readonly kind: 'folders'
	/** Names the source whatever the order of its paths, for *Recent* and the position. */
	readonly key: string
	readonly set: FolderSet
	readonly capabilities: SourceCapabilities
}

/** One connection's upload library, or one album of it (ADR 0041, ADR 0077). */
export interface ImmichSource {
	readonly kind: 'immich'
	readonly key: string
	/** The connection's id from the connections file (ADR 0042). */
	readonly connection: string
	/** The album the source is a slice of; the library has none. */
	readonly albumId?: string
	readonly capabilities: SourceCapabilities
}

/** The source a cull shows. */
export type OpenedSource = FolderSource | ImmichSource

/** What a folder source offers: everything. */
export const EVERYTHING: SourceCapabilities = { series: true, similarity: true, tags: true, delete: true, move: true, removeRaws: true, keepRaw: true, xmp: true, download: true, rotate: true }
/** What an Immich source offers: deciding only (IMMICH-002.17). */
export const DECISIONS_ONLY: SourceCapabilities = { series: false, similarity: false, tags: false, delete: false, move: false, removeRaws: false, keepRaw: false, xmp: false, download: false, rotate: false }

/** What a folder source offers while an admin protects the originals: no delete, no *Remove RAWs*, no move (ADR 0079). */
export const PROTECTED_ORIGINALS: SourceCapabilities = { ...EVERYTHING, delete: false, move: false, removeRaws: false }

/** The folder set as a source that allows everything. */
export function folderSource(set: FolderSet): FolderSource {
	return { kind: 'folders', key: `folders:${folderSetKey(set)}`, set, capabilities: EVERYTHING }
}

/** The connection's library, or one of its albums, as a source that allows deciding only. */
export function immichSource(connection: string, albumId: string | null = null): ImmichSource {
	const library: ImmichSource = { kind: 'immich', key: `immich:${connection}`, connection, capabilities: DECISIONS_ONLY }
	return albumId === null ? library : { ...library, key: `${library.key}/albums/${albumId}`, albumId }
}

/** Whether both name the same source, or both none. */
export function sameSource(first: OpenedSource | null, second: OpenedSource | null): boolean {
	return first?.key === second?.key
}

/** The folder set of a folder source, null for any other or none. */
export function folderSetOf(source: OpenedSource | null): FolderSet | null {
	return source?.kind === 'folders' ? source.set : null
}
