// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichFoldersApi } from '../../../src/immich/immich-folders.ts'
import type { AlbumSummary, ImmichAlbum } from '../../../src/logic/immich-albums.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImmichFolderRoots from '../../../src/components/ImmichFolderRoots.vue'
import { useImmichFolders } from '../../../src/immich/immich-folders.ts'

enableAutoUnmount(afterEach)

const album = (n: number, extra: Partial<ImmichAlbum> = {}): ImmichAlbum => ({ albumId: `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Album ${n}`, shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null, ...extra })
interface Connection { id: string, label: string, total: number | null }
const SUMMARY: AlbumSummary = { assetCount: 10, picked: 5, rejected: 1, undecided: 4, newestAt: 1_794_996_400, done: null }
const LIBRARY = { assetCount: 8420, picked: 4000, rejected: 20, undecided: 4400 }
const PHONE: Connection = { id: 'andy-phone', label: 'Andy’s phone', total: 8420 }
const IPAD: Connection = { id: 'family-ipad', label: 'Family iPad', total: null }

function failure(error: string) {
	return Object.assign(new Error(error), { response: { status: 502, data: { error } } })
}

async function mountRoots(api: Partial<ImmichFoldersApi> = {}, connections = [PHONE]) {
	const full: ImmichFoldersApi = {
		albums: async () => ({ albums: [album(1), album(2, { shared: true })], nextCursor: null }),
		summary: async () => SUMMARY,
		done: async (_c, _a, assets) => ({ at: 1_795_000_000, assets }),
		reopen: async () => undefined,
		tally: async () => ({ done: 0, albums: 2 }),
		library: async () => LIBRARY,
		...api,
	}
	const folders = useImmichFolders(full, { toast: () => () => undefined, toastError: vi.fn() })
	const observeNear = vi.fn((_target: Element, _root: Element | null, onNear: () => void) => {
		onNear()
		return () => undefined
	})
	const wrapper = mount(ImmichFolderRoots, { props: { connections, folders, observeNear } })
	await flushPromises()
	return { wrapper, folders, observeNear }
}

const names = (wrapper: Awaited<ReturnType<typeof mountRoots>>['wrapper']) => wrapper.findAll('.folder-row__name').map((each) => each.text())

describe('ImmichFolderRoots', () => {
	// spec: IMMICH-005.6
	it('shows a connection as a root named after its label, Library first, then its albums', async () => {
		const { wrapper } = await mountRoots()

		expect(wrapper.findAll('h2, h3').map((each) => each.text())).toEqual(['Andy’s phone'])
		expect(wrapper.text()).not.toContain('Immich')
		expect(names(wrapper)).toEqual(['Library', 'Album 1', 'Album 2'])
		expect(wrapper.findAll('.folder-row')[0]!.text()).toContain('8,420 photos')
	})

	// spec: IMMICH-005.6
	it('shows the Library row with its counts, undecided count and progress bar like a folder row', async () => {
		const { wrapper } = await mountRoots()
		const library = wrapper.findAll('.folder-row')[0]!

		expect(library.findAll('.folder-row__counts span').map((each) => each.text())).toEqual(['8,420 photos', '4,400 undecided'])
		expect(library.findAll('.folder-row__split span').map((each) => each.attributes('style'))).toEqual(['width: 48%;', 'width: 52%;', 'width: 0%;'])
	})

	// spec: IMMICH-005.6
	it('keeps the uploads of the connection on the Library row while it is not counted or failed', async () => {
		const { wrapper } = await mountRoots({ library: () => Promise.reject(new Error('down')) })
		const library = wrapper.findAll('.folder-row')[0]!

		expect(library.find('.folder-row__counts').text()).toBe('8,420 photos')
		expect(library.find('.folder-row__split').exists()).toBe(false)
	})

	// spec: IMMICH-005.37
	it('counts the albums that came into view, and only those', async () => {
		const summary = vi.fn(async () => SUMMARY)
		const { wrapper } = await mountRoots({ summary })
		expect(summary).toHaveBeenCalledTimes(2)
		expect(wrapper.findAll('.folder-row__counts')[1]!.text()).toContain('10 photos')

		const none = vi.fn(async () => SUMMARY)
		const quiet = mount(ImmichFolderRoots, { props: { connections: [PHONE], folders: useImmichFolders({ albums: async () => ({ albums: [album(1)], nextCursor: null }), summary: none, done: async () => ({ at: 1, assets: 1 }), reopen: async () => undefined, tally: async () => ({ done: 0, albums: 1 }), library: async () => LIBRARY }, { toast: () => () => undefined, toastError: vi.fn() }), observeNear: () => () => undefined } })
		await flushPromises()
		expect(none).not.toHaveBeenCalled()
		expect(quiet.text()).toContain('Counting…')
	})

	// spec: IMMICH-005.12
	it('marks an album done from its row', async () => {
		const { wrapper } = await mountRoots()

		await wrapper.findAll('.folder-row__mark-done')[0]!.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.folder-row')[1]!.classes()).toContain('folder-row--done')
		expect(wrapper.findAll('.folder-row__reopen')).toHaveLength(1)
	})

	// spec: IMMICH-005.21
	it('culls the library of a connection and one of its albums', async () => {
		const { wrapper } = await mountRoots()

		await wrapper.findAll('.folder-row__cull')[0]!.trigger('click')
		await wrapper.findAll('.folder-row__cull')[2]!.trigger('click')

		expect(wrapper.emitted('cull')).toEqual([['andy-phone', null], ['andy-phone', album(2).albumId]])
	})

	// spec: IMMICH-005.35
	it('says No albums yet. under the Library row of a connection without albums', async () => {
		const { wrapper } = await mountRoots({ albums: async () => ({ albums: [], nextCursor: null }) })

		expect(names(wrapper)).toEqual(['Library'])
		expect(wrapper.find('.immich-roots__note').text()).toBe('No albums yet.')
	})

	// spec: IMMICH-005.43
	it('shows an unreachable connection as its state with Try again, and keeps the other connection working', async () => {
		let asked = 0
		const { wrapper } = await mountRoots({
			albums: async (id) => {
				asked++
				if (id === 'andy-phone' && asked <= 2) {
					throw failure('unreachable')
				}
				return { albums: [album(1)], nextCursor: null }
			},
		}, [PHONE, IPAD])

		const phone = wrapper.findAll('.immich-roots__connection')[0]!
		expect(phone.find('[role="alert"]').text()).toContain('unreachable')
		expect(phone.findAll('.folder-row__name').map((each) => each.text())).toEqual(['Library'])
		expect(wrapper.findAll('.immich-roots__connection')[1]!.findAll('.folder-row__name').map((each) => each.text())).toEqual(['Library', 'Album 1'])

		await phone.find('.immich-roots__retry').trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.immich-roots__connection')[0]!.find('[role="alert"]').exists()).toBe(false)
		expect(wrapper.findAll('.immich-roots__connection')[0]!.findAll('.folder-row__name').map((each) => each.text())).toEqual(['Library', 'Album 1'])
	})

	// spec: IMMICH-005.5
	it('asks the next page when the row after the last album comes into view', async () => {
		const albums = vi.fn(async (_id: string, cursor: string | null) => (cursor === null ? { albums: [album(1)], nextCursor: 'c1' } : { albums: [album(2)], nextCursor: null }))
		const { wrapper } = await mountRoots({ albums })

		expect(albums).toHaveBeenCalledTimes(2)
		expect(names(wrapper)).toEqual(['Library', 'Album 1', 'Album 2'])
	})

	// spec: IMMICH-005.39
	it('counts a failed album again from its Try again', async () => {
		let asked = 0
		const { wrapper } = await mountRoots({
			summary: async () => {
				asked++
				if (asked === 1) {
					throw failure('unreachable')
				}
				return SUMMARY
			},
		})
		expect(wrapper.findAll('.folder-row__retry')).toHaveLength(1)

		await wrapper.find('.folder-row__retry').trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.folder-row__retry')).toHaveLength(0)
	})
})
