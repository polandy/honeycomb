// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichFoldersApi } from '../../src/immich/immich-folders.ts'
import type { AlbumSummary, ImmichAlbum } from '../../src/logic/immich-albums.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useImmichFolders } from '../../src/immich/immich-folders.ts'
import { UNDO_MS } from '../../src/shared/toast.ts'

const ICELAND: ImmichAlbum = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }
const OPEN: AlbumSummary = { assetCount: 43, picked: 1, rejected: 1, undecided: 41, newestAt: 1_794_996_400, done: null }
const DONE_AT = 1_795_000_000

/** Folders over an API that answers at once; the album Iceland is counted when `summary` is given. */
async function counted(overrides: Partial<ImmichFoldersApi> = {}, summary: AlbumSummary = OPEN) {
	const api: ImmichFoldersApi = {
		albums: vi.fn(async () => ({ albums: [ICELAND], nextCursor: null })),
		summary: vi.fn(async () => summary),
		done: vi.fn(async (_connection: string, _album: string, assets: number) => ({ at: DONE_AT, assets })),
		reopen: vi.fn(async () => undefined),
		tally: vi.fn(async () => ({ done: 0, albums: 1 })),
		library: vi.fn(async () => ({ assetCount: 20, picked: 5, rejected: 3, undecided: 12 })),
		...overrides,
	}
	const toast = vi.fn(() => () => undefined)
	const toastError = vi.fn()
	const folders = useImmichFolders(api, { toast, toastError })
	const albums = folders.albums('andy-phone')
	await flushPromises()
	albums.request(ICELAND.albumId)
	await flushPromises()
	return { api, folders, albums, toast, toastError }
}

const shown = (albums: Awaited<ReturnType<typeof counted>>['albums']) => (albums.summaries.value[ICELAND.albumId] as AlbumSummary).done

/** The Undo action of the first toast. */
function undoOf(toast: { mock: { calls: unknown[][] } }): { run: () => void } {
	const action: { run?: () => void } | undefined = toast.mock.calls[0]?.[1] as { run?: () => void } | undefined
	if (action?.run === undefined) {
		throw new Error('the toast offered no Undo')
	}
	return { run: action.run }
}

describe('useImmichFolders', () => {
	it('keeps one album list per connection, asking its first page once', async () => {
		const { api, folders, albums } = await counted()

		expect(folders.albums('andy-phone')).toBe(albums)
		expect(folders.albums('family-ipad')).not.toBe(albums)
		expect(api.albums).toHaveBeenCalledTimes(2)
	})

	// spec: IMMICH-005.6
	it('counts the library of a connection once and keeps the answer', async () => {
		const { api, folders } = await counted()

		await folders.loadLibrary('andy-phone')
		await folders.loadLibrary('andy-phone')

		expect(api.library).toHaveBeenCalledTimes(1)
		expect(folders.libraries.value['andy-phone']).toEqual({ assetCount: 20, picked: 5, rejected: 3, undecided: 12 })
	})

	// spec: IMMICH-005.6
	it('marks the library failed when it cannot be counted', async () => {
		const { folders } = await counted({ library: vi.fn(() => Promise.reject(new Error('down'))) })

		await folders.loadLibrary('andy-phone')

		expect(folders.libraries.value['andy-phone']).toBe('failed')
	})

	// spec: IMMICH-005.12, IMMICH-005.41
	it('marks the album done with the photos counted and offers Undo', async () => {
		const { api, folders, albums, toast } = await counted()

		await folders.markDone('andy-phone', ICELAND)

		expect(api.done).toHaveBeenCalledWith('andy-phone', ICELAND.albumId, 43)
		expect(shown(albums)).toEqual({ at: DONE_AT, assets: 43 })
		expect(toast).toHaveBeenCalledWith('Marked Iceland done', expect.objectContaining({ label: 'Undo' }), undefined, [], UNDO_MS)
	})

	// spec: IMMICH-005.14
	it('removes the status again on Undo', async () => {
		const { api, folders, albums, toast } = await counted()
		await folders.markDone('andy-phone', ICELAND)

		const undo = undoOf(toast)
		undo.run()
		await flushPromises()

		expect(api.reopen).toHaveBeenCalledWith('andy-phone', ICELAND.albumId)
		expect(shown(albums)).toBeNull()
	})

	it('says so and keeps the album open when Mark done fails', async () => {
		const { folders, albums, toast, toastError } = await counted({ done: vi.fn(() => Promise.reject(new Error('down'))) })

		await folders.markDone('andy-phone', ICELAND)

		expect(toastError).toHaveBeenCalledWith('Could not mark Iceland done.')
		expect(toast).not.toHaveBeenCalled()
		expect(shown(albums)).toBeNull()
	})

	it('marks nothing while the album is not counted', async () => {
		const { api, folders } = await counted({ summary: vi.fn(() => new Promise<AlbumSummary>(() => undefined)) })

		await folders.markDone('andy-phone', ICELAND)

		expect(api.done).not.toHaveBeenCalled()
	})

	it('marks an album once while its write runs', async () => {
		let release: () => void = () => undefined
		const gate = new Promise<void>((resolve) => {
			release = resolve
		})
		const { api, folders } = await counted({ done: vi.fn(async (_c: string, _a: string, assets: number) => {
			await gate
			return { at: DONE_AT, assets }
		}) })

		const first = folders.markDone('andy-phone', ICELAND)
		const second = folders.markDone('andy-phone', ICELAND)
		expect(folders.marking.value.has(ICELAND.albumId)).toBe(true)
		release()
		await Promise.all([first, second])

		expect(api.done).toHaveBeenCalledTimes(1)
		expect(folders.marking.value.size).toBe(0)
	})

	// spec: IMMICH-005.14
	it('reopens a done album and offers Undo, which marks it done as of the same photos', async () => {
		const { api, folders, albums, toast } = await counted({}, { ...OPEN, done: { at: DONE_AT, assets: 40 } })

		await folders.reopen('andy-phone', ICELAND)

		expect(api.reopen).toHaveBeenCalledWith('andy-phone', ICELAND.albumId)
		expect(shown(albums)).toBeNull()
		expect(toast).toHaveBeenCalledWith('Reopened Iceland', expect.objectContaining({ label: 'Undo' }), undefined, [], UNDO_MS)

		const undo = undoOf(toast)
		undo.run()
		await flushPromises()

		expect(api.done).toHaveBeenCalledWith('andy-phone', ICELAND.albumId, 40)
		expect(shown(albums)).toEqual({ at: DONE_AT, assets: 40 })
	})

	it('says so and keeps the status when Reopen fails', async () => {
		const { folders, albums, toastError } = await counted({ reopen: vi.fn(() => Promise.reject(new Error('down'))) }, { ...OPEN, done: { at: DONE_AT, assets: 40 } })

		await folders.reopen('andy-phone', ICELAND)

		expect(toastError).toHaveBeenCalledWith('Could not reopen Iceland.')
		expect(shown(albums)).toEqual({ at: DONE_AT, assets: 40 })
	})

	// spec: IMMICH-005.19
	it('sums the tally of the connections that answered and leaves the others out', async () => {
		const tally = vi.fn(async (connection: string) => {
			if (connection === 'family-ipad') {
				throw new Error('unreachable')
			}
			return { done: 3, albums: 10 }
		})
		const { folders } = await counted({ tally })
		expect(folders.tally.value).toBeNull()

		await folders.loadTally(['andy-phone', 'family-ipad'])
		expect(folders.tally.value).toEqual({ done: 3, albums: 10 })

		await folders.loadTally([])
		expect(folders.tally.value).toBeNull()
	})

	// spec: IMMICH-005.19
	it('counts a marked and a reopened album in the tally at once', async () => {
		const { folders } = await counted({ tally: vi.fn(async () => ({ done: 3, albums: 10 })) })
		await folders.loadTally(['andy-phone'])

		await folders.markDone('andy-phone', ICELAND)
		expect(folders.tally.value).toEqual({ done: 4, albums: 10 })

		await folders.reopen('andy-phone', ICELAND)
		expect(folders.tally.value).toEqual({ done: 3, albums: 10 })
	})
})
