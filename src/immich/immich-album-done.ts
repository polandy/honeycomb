// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AlbumDone, AlbumsDoneTally } from '../logic/immich-albums.ts'
import type { useToast } from '../shared/toast.ts'
import type { ImmichAlbums } from './immich-album-list.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { UNDO_MS } from '../shared/toast.ts'

/** The server calls of the albums' Done status. */
export interface ImmichAlbumDoneApi {
	readonly done: (connectionId: string, albumId: string, assets: number) => Promise<AlbumDone>
	readonly reopen: (connectionId: string, albumId: string) => Promise<void>
	readonly tally: (connectionId: string) => Promise<AlbumsDoneTally>
}

/** What *Mark done* and *Reopen* of the open album show. */
export interface AlbumMark {
	readonly done: boolean
	/** Why neither can run now, its status or count being unknown; null when it can. */
	readonly blocked: string | null
	readonly busy: boolean
	/** An album without photos offers neither (IMMICH-005.33). */
	readonly empty: boolean
}

/** What the flow is given: the server, the source list, what is shown and the toast. */
export interface ImmichAlbumDoneContext {
	readonly api: ImmichAlbumDoneApi
	readonly albums: Pick<ImmichAlbums, 'list' | 'summaries' | 'recounting' | 'patch'>
	/** The connection whose albums the source list shows, null outside the Immich source. */
	readonly connectionId: () => string | null
	/** The open album, null in the library. */
	readonly albumId: () => string | null
	readonly toast: Pick<ReturnType<typeof useToast>, 'show' | 'showError'>
}

/** One album of one connection, with its name for the toasts. */
interface Album {
	readonly connectionId: string
	readonly albumId: string
	readonly name: string
}

/** *Mark done* and *Reopen* of the open album, their *Undo*, and the albums done count (IMMICH-005.12, .14, .19, .50). */
export function useImmichAlbumDone(context: ImmichAlbumDoneContext) {
	const writing = shallowRef<ReadonlySet<string>>(new Set())
	const tally = ref<AlbumsDoneTally | null>(null)
	/** Bumped on every count asked, so only the newest answer is shown. */
	let asked = 0

	/** Counts the shown connection's albums done; the line stays empty when it cannot (IMMICH-005.43). */
	async function count(): Promise<void> {
		const connectionId = context.connectionId()
		const mine = ++asked
		if (connectionId === null) {
			return
		}
		try {
			const answer = await context.api.tally(connectionId)
			if (mine === asked) {
				tally.value = answer
			}
		} catch (error: unknown) {
			logger.warn('Could not count the Immich albums done', { error })
			if (mine === asked) {
				tally.value = null
			}
		}
	}
	watch(context.connectionId, () => {
		tally.value = null
		fireAndLog(count(), 'Could not show the Immich albums done')
	}, { immediate: true })

	const keyOf = (connectionId: string, albumId: string) => `${connectionId}/${albumId}`

	/** The counted summary of an album, null while asked or failed. */
	function summaryOf(albumId: string) {
		const summary = context.albums.summaries.value[albumId]
		return typeof summary === 'object' ? summary : null
	}

	/** Why the album's count, which *Mark done* stores, cannot be used now (IMMICH-005.41). */
	function blockedBy(albumId: string): string | null {
		const summary = context.albums.summaries.value[albumId]
		if (summary === undefined || context.albums.recounting.value.has(albumId)) {
			return t('honeycomb', 'Counting…')
		}
		return typeof summary === 'object' ? null : t('honeycomb', 'Could not count')
	}

	const mark = computed<AlbumMark | null>(() => {
		const connectionId = context.connectionId()
		const albumId = context.albumId()
		if (connectionId === null || albumId === null) {
			return null
		}
		const summary = summaryOf(albumId)
		return { done: (summary?.done ?? null) !== null, blocked: blockedBy(albumId), busy: writing.value.has(keyOf(connectionId, albumId)), empty: summary?.assetCount === 0 }
	})

	/** Shows a written status, unless another connection is shown by now, and counts again. */
	function show(album: Album, done: AlbumDone | null) {
		if (context.connectionId() === album.connectionId) {
			context.albums.patch(album.albumId, { done })
			fireAndLog(count(), 'Could not show the Immich albums done')
		}
	}

	/** Holds the album busy while `write` runs; a refusal says `failure` and answers false. */
	async function busyWhile(album: Album, failure: string, write: () => Promise<AlbumDone | null>): Promise<boolean> {
		const key = keyOf(album.connectionId, album.albumId)
		if (writing.value.has(key)) {
			return false
		}
		writing.value = new Set([...writing.value, key])
		try {
			show(album, await write())
			return true
		} catch (error: unknown) {
			logger.error('Could not change the Done status of the Immich album', { error })
			context.toast.showError(failure)
			return false
		} finally {
			writing.value = new Set([...writing.value].filter((each) => each !== key))
		}
	}

	/** Marks the album done as of `assets` photos; Immich is not written (IMMICH-005.12). */
	function markDone(album: Album, assets: number) {
		const failure = t('honeycomb', 'Could not mark {album} done.', { album: album.name }, undefined, PLAIN_TEXT)
		return busyWhile(album, failure, () => context.api.done(album.connectionId, album.albumId, assets))
	}

	/** Removes the album's Done status (IMMICH-005.14). */
	function reopen(album: Album) {
		const failure = t('honeycomb', 'Could not reopen {album}.', { album: album.name }, undefined, PLAIN_TEXT)
		return busyWhile(album, failure, async () => {
			await context.api.reopen(album.connectionId, album.albumId)
			return null
		})
	}

	/** Says what was done and offers to take it back. */
	function offerUndo(message: string, run: () => Promise<boolean>) {
		context.toast.show(message, { label: t('honeycomb', 'Undo'), run: () => fireAndLog(run(), 'Could not undo the change of an Immich album') }, undefined, [], UNDO_MS)
	}

	/** *Mark done* on an open album, *Reopen* on a done one. */
	async function toggle(): Promise<void> {
		const connectionId = context.connectionId()
		const albumId = context.albumId()
		const summary = albumId === null ? null : summaryOf(albumId)
		if (connectionId === null || albumId === null || summary === null || blockedBy(albumId) !== null) {
			return
		}
		const name = context.albums.list.value.albums.find((each) => each.albumId === albumId)?.name ?? t('honeycomb', 'Album')
		const album = { connectionId, albumId, name }
		const before = summary.done ?? null
		if (before === null) {
			if (await markDone(album, summary.assetCount)) {
				offerUndo(t('honeycomb', 'Marked {album} done', { album: name }, undefined, PLAIN_TEXT), () => reopen(album))
			}
		} else if (await reopen(album)) {
			offerUndo(t('honeycomb', 'Reopened {album}', { album: name }, undefined, PLAIN_TEXT), () => markDone(album, before.assets))
		}
	}

	return { mark, tally, toggle }
}
