// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FoldersHome as Home } from '../../../src/folders/folders-home.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef } from 'vue'
import FoldersHome from '../../../src/components/FoldersHome.vue'
import FoldersScreen from '../../../src/components/FoldersScreen.vue'
import ImmichFolderRoots from '../../../src/components/ImmichFolderRoots.vue'
import LibrarySetup from '../../../src/components/LibrarySetup.vue'
import { useImmichFolders } from '../../../src/immich/immich-folders.ts'
import { row } from '../logic/folder-fixtures.ts'

const LAST = { folderSet: { paths: ['/Photos/Trip'], subfolders: false }, fileId: 5, decided: 1, total: 3 }

/** A home with the roots, its actions recorded. */
function fakeHome(roots: readonly string[]) {
	return {
		rows: shallowRef([row({ path: '/Photos/Trip' })]),
		state: ref('ready' as const),
		updating: ref(null),
		updateFailed: ref(false),
		withoutPhotos: ref({}),
		shown: ref(true),
		fromList: ref(false),
		roots: computed(() => roots),
		refresh: vi.fn(async () => undefined),
		refreshQuietly: vi.fn(async () => undefined),
		show: vi.fn(async () => undefined),
		leave: vi.fn(),
		check: vi.fn(async () => true),
		cull: vi.fn(),
		cullNew: vi.fn(),
		moveFolder: vi.fn(),
		browse: vi.fn(),
		last: computed(() => LAST),
		continueLast: vi.fn(),
		hide: vi.fn(),
		markDone: vi.fn(async () => undefined),
		reopen: vi.fn(async () => undefined),
		markAllDone: vi.fn(async () => undefined),
		reopenAll: vi.fn(async () => undefined),
		changed: shallowRef({ fileId: 1 }),
		marking: shallowRef<ReadonlySet<number>>(new Set([1])),
		finishing: computed(() => null),
		markFinished: vi.fn(async () => undefined),
		setDone: vi.fn(),
		back: vi.fn(),
		saveRoots: vi.fn(),
		includeSubfolders: computed(() => false),
		setIncludeSubfolders: vi.fn(),
		hideDone: computed(() => true),
		setHideDone: vi.fn(),
		now: () => 0,
	} satisfies Home
}

function mountHome(home: Home, originalsProtected = false) {
	return mount(FoldersHome, { props: { home, listFolders: async () => [], originalsProtected }, global: { stubs: { LibrarySetup: true, FoldersScreen: true } } })
}

describe('FoldersHome', () => {
	// spec: FOLDERS-007.26
	it('gives the screen the last position and continues it', () => {
		const home = fakeHome(['/Photos'])
		const wrapper = mountHome(home)
		const screen = wrapper.findComponent(FoldersScreen)

		expect(screen.props('last')).toEqual(LAST)
		screen.vm.$emit('continue')
		expect(home.continueLast).toHaveBeenCalledTimes(1)
	})

	// spec: FOLDERS-007.5
	it('asks for the library without roots and saves the chosen ones', () => {
		const home = fakeHome([])
		const wrapper = mountHome(home)

		expect(wrapper.findComponent(FoldersScreen).exists()).toBe(false)
		wrapper.findComponent(LibrarySetup).vm.$emit('save', ['/Photos'])

		expect(home.saveRoots).toHaveBeenCalledWith(['/Photos'])
	})

	// spec: MOVE-004.31
	it('hands the protected switch to the screen', () => {
		expect(mountHome(fakeHome(['/Photos']), true).findComponent(FoldersScreen).props('originalsProtected')).toBe(true)
		expect(mountHome(fakeHome(['/Photos'])).findComponent(FoldersScreen).props('originalsProtected')).toBe(false)
	})

	// spec: FOLDERS-007.13
	it('lists the folders of the roots and culls the one chosen', () => {
		const home = fakeHome(['/Photos'])
		const wrapper = mountHome(home)

		expect(wrapper.findComponent(LibrarySetup).exists()).toBe(false)
		expect(wrapper.findComponent(FoldersScreen).props('roots')).toEqual(['/Photos'])
		wrapper.findComponent(FoldersScreen).vm.$emit('cull', { paths: ['/Photos/Trip'], subfolders: false })

		expect(home.cull).toHaveBeenCalledWith({ paths: ['/Photos/Trip'], subfolders: false })
	})

	// spec: FOLDERS-008.2, FOLDERS-008.3, FOLDERS-008.4, FOLDERS-008.7, FOLDERS-008.23, MOVE-005.12, FOLDERS-007.32
	it('hands the screen the changed row and marks, reopens, culls the new photos, moves or browses the folder it asks for', () => {
		const home = fakeHome(['/Photos'])
		const wrapper = mountHome(home)
		const screen = wrapper.findComponent(FoldersScreen)
		const trip = home.rows.value[0]

		expect(screen.props('focusRow')).toEqual({ fileId: 1 })
		expect([...screen.props('marking')!]).toEqual([1])
		screen.vm.$emit('markDone', trip)
		screen.vm.$emit('reopen', trip)
		screen.vm.$emit('cullNew', { paths: ['/Photos/Trip'], subfolders: false })
		screen.vm.$emit('moveFolder', { paths: ['/Photos/Trip'], subfolders: false })
		screen.vm.$emit('browse', { paths: ['/Photos/Trip'], subfolders: false })

		expect(home.markDone).toHaveBeenCalledWith(trip)
		expect(home.reopen).toHaveBeenCalledWith(trip)
		expect(home.cullNew).toHaveBeenCalledWith({ paths: ['/Photos/Trip'], subfolders: false })
		expect(home.moveFolder).toHaveBeenCalledWith({ paths: ['/Photos/Trip'], subfolders: false })
		expect(home.browse).toHaveBeenCalledWith({ paths: ['/Photos/Trip'], subfolders: false })
	})

	// spec: FOLDERS-009.5
	it('hands the screen the saved switch Include subfolders and saves its change', () => {
		const home = fakeHome(['/Photos'])
		const screen = mountHome(home).findComponent(FoldersScreen)

		expect(screen.props('includeSubfolders')).toBe(false)
		screen.vm.$emit('update:includeSubfolders', true)

		expect(home.setIncludeSubfolders).toHaveBeenCalledWith(true)
	})

	// spec: FOLDERS-002.17
	it('hands the screen the saved toggle Hide done and saves its change', () => {
		const home = fakeHome(['/Photos'])
		const screen = mountHome(home).findComponent(FoldersScreen)

		expect(screen.props('hideDone')).toBe(true)
		screen.vm.$emit('update:hideDone', false)

		expect(home.setHideDone).toHaveBeenCalledWith(false)
	})

	// spec: IMMICH-005.6, IMMICH-005.19
	it('shows no Immich rows and no albums done tally without connections', () => {
		const wrapper = mountHome(fakeHome(['/Photos']))

		expect(wrapper.findComponent(ImmichFolderRoots).exists()).toBe(false)
		expect(wrapper.findComponent(FoldersScreen).props('albumsDone')).toBeNull()
	})

	// spec: IMMICH-005.6, IMMICH-005.19
	it('puts the Immich rows into the screen, hands it the tally and passes on the album to cull', async () => {
		const folders = useImmichFolders({
			albums: async () => ({ albums: [], nextCursor: null }),
			summary: async () => { throw new Error('not asked') },
			done: async () => ({ at: 1, assets: 1 }),
			reopen: async () => undefined,
			tally: async () => ({ done: 1, albums: 3 }),
			library: async () => ({ assetCount: 0, picked: 0, rejected: 0, undecided: 0 }),
		}, { toast: () => () => undefined, toastError: vi.fn() })
		await folders.loadTally(['family'])
		const immich = { folders, connections: [{ id: 'family', label: 'Family phones', total: 5 }] }
		const wrapper = mount(FoldersHome, {
			props: { home: fakeHome(['/Photos']), listFolders: async () => [], immich },
			global: { stubs: { LibrarySetup: true, FoldersScreen: { template: '<div><slot /></div>', props: ['albumsDone'] }, ImmichFolderRoots: true } },
		})

		expect(wrapper.findComponent(FoldersScreen).props('albumsDone')).toEqual({ done: 1, albums: 3 })
		wrapper.findComponent(ImmichFolderRoots).vm.$emit('cull', 'family', 'a1')

		expect(wrapper.emitted('cullAlbum')).toEqual([['family', 'a1']])
	})
})
