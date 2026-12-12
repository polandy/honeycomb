// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FailedState } from './immich-connections.ts'

/** One album of a connection as the album list answers it (IMMICH-005.1). */
export interface ImmichAlbum {
	readonly albumId: string
	readonly name: string
	/** Shared with or by the key's account (IMMICH-005.29). */
	readonly shared: boolean
	readonly owned: boolean
	readonly updatedAt: string
	/** Immich's thumbnail asset of the album, null when it has none (IMMICH-005.1). */
	readonly coverAssetId: string | null
}

/** One page of the album list. */
export interface AlbumPage {
	readonly albums: readonly ImmichAlbum[]
	readonly nextCursor: string | null
}

/** The user's Done status of an album: when, and the assets it held then (IMMICH-005.12). */
export interface AlbumDone {
	readonly at: number
	readonly assets: number
}

/** How many albums a connection holds and how many the user marked done (IMMICH-005.19). */
export interface AlbumsDoneTally {
	readonly done: number
	readonly albums: number
}

/** An album's numbers, counted per request (IMMICH-005.8). */
export interface AlbumSummary {
	readonly assetCount: number
	readonly picked: number
	readonly rejected: number
	readonly undecided: number
	/** The newest asset's capture time in Unix seconds, null for an empty album. */
	readonly newestAt: number | null
	/** The user's Done status, null when the album is open. */
	readonly done?: AlbumDone | null
}

/** The numbers of a connection's whole library, as its *Library* row shows them (IMMICH-005.6). */
export interface LibrarySummary {
	readonly assetCount: number
	readonly picked: number
	readonly rejected: number
	readonly undecided: number
}

/** Why the album list failed: a connection state, a key without `album.read`, or null for any other failure. */
export type AlbumsFailure = FailedState | 'scope' | null

/** The albums shown so far and where their paging stands (IMMICH-005.5). */
export interface AlbumList {
	readonly albums: readonly ImmichAlbum[]
	readonly nextCursor: string | null
	/** Whether the first page arrived. */
	readonly started: boolean
	readonly state: 'idle' | 'loading' | 'failed'
	readonly failure: AlbumsFailure
}

/** The list before its first page. */
export const EMPTY_ALBUMS: AlbumList = { albums: [], nextCursor: null, started: false, state: 'idle', failure: null }

/** Whether a page is due: none asked or failed, and the first or a further page is left. */
export function wantsAlbums(list: AlbumList): boolean {
	return list.state === 'idle' && (!list.started || list.nextCursor !== null)
}

/** The list while its next page is asked; a failure shown before is forgotten. */
export function albumsAsked(list: AlbumList): AlbumList {
	return { ...list, state: 'loading', failure: null }
}

/** The list with the page's albums after those shown, each album once (IMMICH-005.20). */
export function albumsArrived(list: AlbumList, page: AlbumPage): AlbumList {
	const shown = new Set(list.albums.map((album) => album.albumId))
	const albums = [...list.albums, ...page.albums.filter((album) => !shown.has(album.albumId))]
	return { albums, nextCursor: page.nextCursor, started: true, state: 'idle', failure: null }
}

/** The list after a failed page: the albums shown stay (IMMICH-005.38). */
export function albumsFailed(list: AlbumList, failure: AlbumsFailure): AlbumList {
	return { ...list, state: 'failed', failure }
}

/** What an album's row says: counting, failed, empty, or its numbers. */
export type AlbumRow
	= | { readonly kind: 'counting' | 'failed' | 'empty' }
		| { readonly kind: 'counted', readonly count: number, readonly undecided: number, readonly newestAt: number, readonly complete: boolean, readonly done: AlbumDone | null, readonly added: number }

/** The row of an album from its summary, `failed` when it could not be counted, none while asked (IMMICH-005.8, .10, .11). */
export function albumRow(summary: AlbumSummary | 'failed' | undefined): AlbumRow {
	if (summary === undefined) {
		return { kind: 'counting' }
	}
	if (summary === 'failed') {
		return { kind: 'failed' }
	}
	if (summary.assetCount === 0 || summary.newestAt === null) {
		return { kind: 'empty' }
	}
	const done = summary.done ?? null
	const added = done === null ? 0 : Math.max(0, summary.assetCount - done.assets)
	// a done album's undecided assets count as decided but its new ones (IMMICH-005.49)
	const undecided = done === null ? summary.undecided : Math.min(summary.undecided, added)
	return { kind: 'counted', count: summary.assetCount, undecided, newestAt: summary.newestAt, complete: undecided === 0, done, added }
}
