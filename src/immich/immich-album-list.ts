// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AlbumList, AlbumPage, AlbumSummary } from '../logic/immich-albums.ts'

import { ref } from 'vue'
import { immichAlbumsFailure } from '../api/immich.ts'
import { albumsArrived, albumsAsked, albumsFailed, EMPTY_ALBUMS, wantsAlbums } from '../logic/immich-albums.ts'
import { logger } from '../shared/logger.ts'

/** The server calls the album list works through. */
export interface ImmichAlbumsApi {
	readonly albums: (connectionId: string, cursor: string | null) => Promise<AlbumPage>
	readonly summary: (connectionId: string, albumId: string) => Promise<AlbumSummary>
}

/** The albums of the opened connection in the source list, paged, each counted one after another (IMMICH-005.4 to .11). */
export function useImmichAlbums(api: ImmichAlbumsApi) {
	const list = ref<AlbumList>(EMPTY_ALBUMS)
	const summaries = ref<Record<string, AlbumSummary | 'failed'>>({})
	let connectionId: string | null = null
	/** Bumped on every show and close, so a late answer of a connection left meanwhile is dropped. */
	let generation = 0
	let queue: string[] = []
	let counting = false

	/** Asks the page after the albums shown. */
	function ask() {
		const shown = connectionId
		if (shown === null) {
			return
		}
		const asked = generation
		const cursor = list.value.nextCursor
		list.value = albumsAsked(list.value)
		api.albums(shown, cursor).then((page) => {
			if (asked !== generation) {
				return
			}
			list.value = albumsArrived(list.value, page)
			queue.push(...page.albums.map((album) => album.albumId))
			count()
		}, (error: unknown) => {
			if (asked === generation) {
				list.value = albumsFailed(list.value, immichAlbumsFailure(error))
			}
		}).catch((error: unknown) => logger.error('Could not show the Immich albums.', { error }))
	}

	/** Counts the next album in the queue unless one is being counted. */
	function count() {
		const albumId = queue.shift()
		if (counting || connectionId === null || albumId === undefined) {
			if (albumId !== undefined) {
				queue.unshift(albumId)
			}
			return
		}
		counting = true
		const asked = generation
		const done = (summary: AlbumSummary | 'failed') => {
			if (asked !== generation) {
				return
			}
			summaries.value = { ...summaries.value, [albumId]: summary }
			counting = false
			count()
		}
		api.summary(connectionId, albumId).then(done, () => done('failed'))
			.catch((error: unknown) => logger.error('Could not count an Immich album.', { error }))
	}

	/** Starts over with nothing shown. */
	function reset(shown: string | null) {
		generation++
		connectionId = shown
		list.value = EMPTY_ALBUMS
		summaries.value = {}
		queue = []
		counting = false
	}

	/** Shows the albums of a connection; the one already shown stays. */
	function show(shown: string) {
		if (shown === connectionId) {
			return
		}
		reset(shown)
		ask()
	}

	/** Asks the next page when one is left and none is asked or failed. */
	function more() {
		if (wantsAlbums(list.value)) {
			ask()
		}
	}

	/** Asks the failed page again. */
	function retry() {
		if (list.value.state === 'failed') {
			ask()
		}
	}

	/** Drops every album shown, when the Immich source closes. */
	function close() {
		reset(null)
	}

	return { list, summaries, show, more, retry, close }
}

/** The album list of the opened connection, as the navigation shows it. */
export type ImmichAlbums = ReturnType<typeof useImmichAlbums>
