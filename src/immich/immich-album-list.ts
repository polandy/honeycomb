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
export function useImmichAlbums(api: ImmichAlbumsApi, options: { eager?: boolean } = {}) {
	const eager = options.eager ?? true
	const list = ref<AlbumList>(EMPTY_ALBUMS)
	const summaries = ref<Record<string, AlbumSummary | 'failed'>>({})
	let connectionId: string | null = null
	/** Bumped on every show and close, so a late answer of a connection left meanwhile is dropped. */
	let generation = 0
	let queue: string[] = []
	let counting: string | null = null
	/** The albums asked again whose new numbers have not arrived. */
	const recounting = ref<ReadonlySet<string>>(new Set())
	/** A change made while its album is being counted, which the older answer must not undo. */
	let changed: Partial<AlbumSummary> = {}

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
			if (eager) {
				// An open album may be counted before its page arrives.
				queue.push(...page.albums.map((album) => album.albumId).filter((id) => id !== counting && !queue.includes(id) && !(id in summaries.value)))
				count()
			}
		}, (error: unknown) => {
			if (asked === generation) {
				list.value = albumsFailed(list.value, immichAlbumsFailure(error))
			}
		}).catch((error: unknown) => logger.error('Could not show the Immich albums.', { error }))
	}

	/** Counts the next album in the queue unless one is being counted. */
	function count() {
		const albumId = queue.shift()
		if (counting !== null || connectionId === null || albumId === undefined) {
			if (albumId !== undefined) {
				queue.unshift(albumId)
			}
			return
		}
		counting = albumId
		changed = {}
		const asked = generation
		const done = (summary: AlbumSummary | 'failed') => {
			if (asked !== generation) {
				return
			}
			summaries.value = { ...summaries.value, [albumId]: typeof summary === 'object' ? { ...summary, ...changed } : summary }
			counting = null
			if (!queue.includes(albumId)) {
				recounting.value = new Set([...recounting.value].filter((id) => id !== albumId))
			}
			count()
		}
		api.summary(connectionId, albumId).then(done, () => done('failed'))
			.catch((error: unknown) => logger.error('Could not count an Immich album.', { error }))
	}

	/** Counts the album once when it came into view and was not counted yet. */
	function request(albumId: string) {
		if (albumId in summaries.value || albumId === counting || queue.includes(albumId)) {
			return
		}
		queue.push(albumId)
		count()
	}

	/** Counts the album again; the numbers shown stay while it counts, a failed one shows counting. */
	function recount(albumId: string) {
		if (summaries.value[albumId] === 'failed') {
			const { [albumId]: _failed, ...rest } = summaries.value
			summaries.value = rest
		}
		recounting.value = new Set([...recounting.value, albumId])
		queue = [albumId, ...queue.filter((each) => each !== albumId)]
		count()
	}

	/** Changes the numbers shown of a counted album, without asking Immich. */
	function patch(albumId: string, change: Partial<AlbumSummary>) {
		if (albumId === counting) {
			changed = { ...changed, ...change }
		}
		const shown = summaries.value[albumId]
		if (shown !== undefined && shown !== 'failed') {
			summaries.value = { ...summaries.value, [albumId]: { ...shown, ...change } }
		}
	}

	/** Starts over with nothing shown. */
	function reset(shown: string | null) {
		generation++
		connectionId = shown
		list.value = EMPTY_ALBUMS
		summaries.value = {}
		queue = []
		counting = null
		recounting.value = new Set()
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

	return { list, summaries, recounting, show, more, retry, close, request, recount, patch }
}

/** The album list of the opened connection, as the navigation shows it. */
export type ImmichAlbums = ReturnType<typeof useImmichAlbums>
