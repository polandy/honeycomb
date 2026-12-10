import type { AlbumDone, AlbumsDoneTally, AlbumSummary, ImmichAlbum, LibrarySummary } from '../logic/immich-albums.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ToastAction } from '../shared/toast.ts'
import type { ImmichAlbumsApi } from './immich-album-list.ts'

import { computed, ref, shallowRef } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { UNDO_MS } from '../shared/toast.ts'
import { useImmichAlbums } from './immich-album-list.ts'

/** The server seams of the Immich album rows in *Folders* (IMMICH-005.6, .12, .14, .19). */
export interface ImmichFoldersApi extends ImmichAlbumsApi {
	done(connectionId: string, albumId: string, assets: number): Promise<AlbumDone>
	reopen(connectionId: string, albumId: string): Promise<void>
	tally(connectionId: string): Promise<AlbumsDoneTally>
	library(connectionId: string): Promise<LibrarySummary>
}

/** What the folders flow needs of the app. */
export interface ImmichFoldersOptions {
	toast(message: string, action?: ToastAction | null, offer?: ToastAction, details?: readonly string[], duration?: number): () => void
	toastError(message: string): void
}

/** The albums of each connection as rows, *Mark done*, *Reopen*, their *Undo* and the albums done tally (IMMICH-005.6 to .19). */
export function useImmichFolders(api: ImmichFoldersApi, options: ImmichFoldersOptions) {
	const lists = new Map<string, ReturnType<typeof useImmichAlbums>>()
	const marking = shallowRef<ReadonlySet<string>>(new Set())
	const tallies = ref<Record<string, AlbumsDoneTally>>({})
	const asked = new Set<string>()
	const libraries = ref<Record<string, LibrarySummary | 'failed'>>({})

	/** The album list of the connection, its first page asked on the first call. */
	function albums(connectionId: string) {
		let list = lists.get(connectionId)
		if (list === undefined) {
			list = useImmichAlbums(api, { eager: false })
			lists.set(connectionId, list)
			list.show(connectionId)
		}
		return list
	}

	/** Moves the connection's done count by `by` when it is known. */
	function tallyMoved(connectionId: string, by: number) {
		const tally = tallies.value[connectionId]
		if (tally !== undefined) {
			tallies.value = { ...tallies.value, [connectionId]: { ...tally, done: Math.max(0, tally.done + by) } }
		}
	}

	/** Writes the Done status as of `assets` and shows it; whether the server took it. */
	async function write(connectionId: string, album: ImmichAlbum, assets: number, failure: string): Promise<AlbumDone | null> {
		try {
			const done = await api.done(connectionId, album.albumId, assets)
			albums(connectionId).patch(album.albumId, { done })
			tallyMoved(connectionId, 1)
			return done
		} catch (error: unknown) {
			logger.error('Could not mark the Immich album done', { error })
			options.toastError(failure)
			return null
		}
	}

	/** Removes the Done status and shows the album open; whether the server took it. */
	async function remove(connectionId: string, album: ImmichAlbum): Promise<boolean> {
		try {
			await api.reopen(connectionId, album.albumId)
		} catch (error: unknown) {
			logger.error('Could not reopen the Immich album', { error })
			options.toastError(t('honeycomb', 'Could not reopen {album}.', { album: album.name }, undefined, PLAIN_TEXT))
			return false
		}
		albums(connectionId).patch(album.albumId, { done: null })
		tallyMoved(connectionId, -1)
		return true
	}

	/** Marks the counted album done as of the photos it holds now and offers *Undo*; Immich is not written (IMMICH-005.12). */
	async function markDone(connectionId: string, album: ImmichAlbum): Promise<void> {
		const summary = albums(connectionId).summaries.value[album.albumId]
		if (summary === undefined || summary === 'failed' || marking.value.has(album.albumId)) {
			return
		}
		marking.value = new Set([...marking.value, album.albumId])
		try {
			const failure = t('honeycomb', 'Could not mark {album} done.', { album: album.name }, undefined, PLAIN_TEXT)
			if (await write(connectionId, album, summary.assetCount, failure) === null) {
				return
			}
		} finally {
			marking.value = new Set([...marking.value].filter((id) => id !== album.albumId))
		}
		const undo = { label: t('honeycomb', 'Undo'), run: () => fireAndLog(remove(connectionId, album), 'Could not undo the Immich album done') }
		options.toast(t('honeycomb', 'Marked {album} done', { album: album.name }, undefined, PLAIN_TEXT), undo, undefined, [], UNDO_MS)
	}

	/** Reopens the album and offers *Undo*, which marks it done as of the same photos (IMMICH-005.14). */
	async function reopen(connectionId: string, album: ImmichAlbum): Promise<void> {
		const shown: AlbumSummary | 'failed' | undefined = albums(connectionId).summaries.value[album.albumId]
		const before = shown === undefined || shown === 'failed' ? null : shown.done ?? null
		if (!await remove(connectionId, album)) {
			return
		}
		const undo = before === null
			? undefined
			: { label: t('honeycomb', 'Undo'), run: () => fireAndLog(write(connectionId, album, before.assets, t('honeycomb', 'Could not mark {album} done.', { album: album.name }, undefined, PLAIN_TEXT)), 'Could not undo the Immich album reopen') }
		options.toast(t('honeycomb', 'Reopened {album}', { album: album.name }, undefined, PLAIN_TEXT), undo, undefined, [], UNDO_MS)
	}

	/** Asks each connection's tally; one that does not answer is left out (IMMICH-005.19, .43). */
	async function loadTally(connectionIds: readonly string[]): Promise<void> {
		const answers = await Promise.all(connectionIds.map(async (id): Promise<[string, AlbumsDoneTally] | null> => {
			try {
				return [id, await api.tally(id)]
			} catch (error: unknown) {
				logger.warn('Could not count the Immich albums done', { error })
				return null
			}
		}))
		tallies.value = Object.fromEntries(answers.filter((answer) => answer !== null))
	}

	/** Counts the connection's library once; `failed` stays when it could not be counted (IMMICH-005.6). */
	async function loadLibrary(connectionId: string): Promise<void> {
		if (asked.has(connectionId)) {
			return
		}
		asked.add(connectionId)
		try {
			libraries.value = { ...libraries.value, [connectionId]: await api.library(connectionId) }
		} catch (error: unknown) {
			logger.warn('Could not count the Immich library', { error })
			libraries.value = { ...libraries.value, [connectionId]: 'failed' }
		}
	}

	/** The albums done and held over the connections that answered, none when none did. */
	const tally = computed<AlbumsDoneTally | null>(() => {
		const all = Object.values(tallies.value)
		return all.length === 0 ? null : { done: all.reduce((sum, each) => sum + each.done, 0), albums: all.reduce((sum, each) => sum + each.albums, 0) }
	})

	return { albums, libraries, loadLibrary, marking, tally, markDone, reopen, loadTally }
}

/** The Immich folders flow of the app. */
export type ImmichFolders = ReturnType<typeof useImmichFolders>
