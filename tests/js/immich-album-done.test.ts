// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichAlbumDoneApi } from '../../src/immich/immich-album-done.ts'
import type { AlbumDone, AlbumsDoneTally, AlbumSummary } from '../../src/logic/immich-albums.ts'
import type { ToastAction } from '../../src/shared/toast.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useImmichAlbumDone } from '../../src/immich/immich-album-done.ts'
import { useImmichAlbums } from '../../src/immich/immich-album-list.ts'
import { UNDO_MS } from '../../src/shared/toast.ts'

const ICELAND = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }
const ID = ICELAND.albumId
const SUMMARY: AlbumSummary = { assetCount: 40, picked: 10, rejected: 5, undecided: 25, newestAt: 1_794_996_400, done: null }
const DONE: AlbumDone = { at: 1_795_000_000, assets: 40 }

/** The flow over one listed album, with a server that answers at once unless told otherwise. */
async function flowOn(summary: AlbumSummary = SUMMARY, once: () => AlbumSummary | Promise<AlbumSummary> | undefined = () => summary, fails = false) {
	const api = {
		done: vi.fn<ImmichAlbumDoneApi['done']>(async (_connection, _album, assets) => ({ at: DONE.at, assets })),
		reopen: vi.fn<ImmichAlbumDoneApi['reopen']>(async () => undefined),
		tally: vi.fn<ImmichAlbumDoneApi['tally']>(async (): Promise<AlbumsDoneTally> => ({ done: 1, albums: 6 })),
	}
	const albums = useImmichAlbums({ albums: async () => ({ albums: [ICELAND], nextCursor: null }), summary: () => {
		const answer = once()
		if (fails) {
			return Promise.reject(new Error('502'))
		}
		return answer === undefined ? new Promise<AlbumSummary>(() => undefined) : Promise.resolve(answer)
	} })
	const connectionId = ref<string | null>('andy-phone')
	const albumId = ref<string | null>(ID)
	const toasts: { message: string, action: ToastAction | null | undefined, duration: number | undefined }[] = []
	const errors: string[] = []
	const flow = useImmichAlbumDone({
		api,
		albums,
		connectionId: () => connectionId.value,
		albumId: () => albumId.value,
		toast: {
			show: (message, action, _offer, _details, duration) => (toasts.push({ message, action, duration }), () => undefined),
			showError: (message) => (errors.push(message), () => undefined),
		},
	})
	albums.show('andy-phone')
	await flushPromises()
	const done = () => (albums.summaries.value[ID] as AlbumSummary).done
	return { api, albums, flow, connectionId, albumId, toasts, errors, done }
}

describe('useImmichAlbumDone', () => {
	// spec: IMMICH-005.12, IMMICH-005.50
	it('marks the open album done with the photos it holds, shows it and offers Undo', async () => {
		const { api, flow, toasts, done } = await flowOn()
		expect(flow.mark.value).toEqual({ done: false, blocked: null, busy: false, empty: false })

		await flow.toggle()

		expect(api.done).toHaveBeenCalledWith('andy-phone', ID, 40)
		expect(done()).toEqual(DONE)
		expect(flow.mark.value).toMatchObject({ done: true })
		expect(toasts).toEqual([{ message: 'Marked Iceland done', action: expect.objectContaining({ label: 'Undo' }), duration: UNDO_MS }])

		toasts[0]!.action!.run()
		await flushPromises()
		expect(api.reopen).toHaveBeenCalledWith('andy-phone', ID)
		expect(done()).toBeNull()
	})

	// spec: IMMICH-005.14, IMMICH-005.50
	it('reopens a done album and marks it done again on Undo, as of the same photos', async () => {
		const { api, flow, toasts, done } = await flowOn({ ...SUMMARY, assetCount: 43, done: DONE })

		await flow.toggle()

		expect(api.reopen).toHaveBeenCalledWith('andy-phone', ID)
		expect(done()).toBeNull()
		expect(toasts.map((toast) => toast.message)).toEqual(['Reopened Iceland'])

		toasts[0]!.action!.run()
		await flushPromises()
		expect(api.done).toHaveBeenCalledWith('andy-phone', ID, 40)
		expect(done()).toEqual(DONE)
	})

	// spec: IMMICH-005.50
	it('keeps the album open and says so when the server refuses, and reopens the same way', async () => {
		const { api, flow, errors, toasts, done } = await flowOn()
		api.done.mockRejectedValueOnce(new Error('429'))

		await flow.toggle()

		expect(errors).toEqual(['Could not mark Iceland done.'])
		expect(toasts).toEqual([])
		expect(done()).toBeNull()

		await flow.toggle()
		api.reopen.mockRejectedValueOnce(new Error('429'))
		await flow.toggle()

		expect(errors.at(-1)).toBe('Could not reopen Iceland.')
		expect(done()).toEqual(DONE)
	})

	// spec: IMMICH-005.50
	it('is busy while the write runs and writes once for two presses', async () => {
		const { api, flow } = await flowOn()
		let answer!: (done: AlbumDone) => void
		api.done.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))

		const first = flow.toggle()
		await flow.toggle()

		expect(flow.mark.value).toMatchObject({ busy: true })
		expect(api.done).toHaveBeenCalledTimes(1)
		answer(DONE)
		await first
		expect(flow.mark.value).toMatchObject({ busy: false, done: true })
	})

	// spec: IMMICH-005.50
	it('offers nothing without an album, marks an empty one as empty and waits for the count', async () => {
		const empty = await flowOn({ ...SUMMARY, assetCount: 0, undecided: 0, newestAt: null })
		expect(empty.flow.mark.value).toMatchObject({ empty: true })

		empty.albumId.value = 'a1b2c3d4-0000-4000-8000-000000000009'
		expect(empty.flow.mark.value).toEqual({ done: false, blocked: 'Counting…', busy: false, empty: false })
		await empty.flow.toggle()
		expect(empty.api.done).not.toHaveBeenCalled()

		empty.albumId.value = null
		expect(empty.flow.mark.value).toBeNull()
	})

	// spec: IMMICH-005.50
	it('stays blocked when an older count lands after it was asked again, then marks with the new one', async () => {
		let older!: (summary: AlbumSummary) => void
		let newer!: (summary: AlbumSummary) => void
		const counts = [SUMMARY, new Promise<AlbumSummary>((resolve) => (older = resolve)), new Promise<AlbumSummary>((resolve) => (newer = resolve))]
		const { api, albums, flow } = await flowOn(SUMMARY, () => counts.shift())

		albums.recount(ID)
		albums.recount(ID)
		older(SUMMARY)
		await flushPromises()

		expect(flow.mark.value).toMatchObject({ blocked: 'Counting…' })
		await flow.toggle()
		expect(api.done).not.toHaveBeenCalled()

		newer({ ...SUMMARY, assetCount: 43 })
		await flushPromises()
		await flow.toggle()

		expect(api.done).toHaveBeenCalledWith('andy-phone', ID, 43)
	})

	// spec: IMMICH-005.50
	it('says so when the album could not be counted', async () => {
		const { flow } = await flowOn(SUMMARY, () => undefined, true)

		expect(flow.mark.value).toMatchObject({ blocked: 'Could not count' })
	})

	// spec: IMMICH-005.19
	it('counts the albums done of the shown connection, again after a change', async () => {
		const { api, flow } = await flowOn()
		expect(flow.tally.value).toEqual({ done: 1, albums: 6 })
		api.tally.mockResolvedValueOnce({ done: 2, albums: 6 })

		await flow.toggle()
		await flushPromises()

		expect(flow.tally.value).toEqual({ done: 2, albums: 6 })
	})

	// spec: IMMICH-005.19
	it('shows no count of a connection left, and none when it does not answer', async () => {
		const { api, flow, connectionId } = await flowOn()
		api.tally.mockRejectedValueOnce(new Error('502'))

		connectionId.value = 'kids'
		await flushPromises()

		expect(api.tally).toHaveBeenLastCalledWith('kids')
		expect(flow.tally.value).toBeNull()

		connectionId.value = null
		await flushPromises()
		expect(api.tally).toHaveBeenCalledTimes(2)
	})

	// spec: IMMICH-005.19
	it('blanks the count when counting again fails after a change', async () => {
		const { api, flow } = await flowOn()
		api.tally.mockRejectedValueOnce(new Error('429'))

		await flow.toggle()
		await flushPromises()

		expect(flow.tally.value).toBeNull()
	})

	// spec: IMMICH-005.50
	it('leaves another connection\'s list alone when the answer comes late', async () => {
		const { api, albums, flow, connectionId } = await flowOn()
		let answer!: (done: AlbumDone) => void
		api.done.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
		const running = flow.toggle()

		connectionId.value = 'kids'
		albums.show('kids')
		await flushPromises()
		answer(DONE)
		await running

		expect((albums.summaries.value[ID] as AlbumSummary).done).toBeNull()
	})
})
