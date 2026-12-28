// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchPage } from '../../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import GridScreen from '../../../src/components/GridScreen.vue'
import GridToolbar from '../../../src/components/GridToolbar.vue'
import PhotoGrid from '../../../src/components/PhotoGrid.vue'
import SelectionBar from '../../../src/components/SelectionBar.vue'
import { buildHierarchy } from '../../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../../src/search/search-flow.ts'
import { gridStub } from '../app-cull.ts'
import { fakeCullContext, mountInCullContext } from '../cull-context-fake.ts'
import { row } from '../logic/folder-fixtures.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const TREE = buildHierarchy(['/Photos'], [row({ fileId: 1, path: '/Photos/Day 1', photos: 2 }), row({ fileId: 2, path: '/Photos/Day 2', photos: 1 })])
const BEFORE = { anchor: 1, offset: 40, focused: 2 }
const RESULTS = { anchor: 11, offset: 0, focused: 12 }

/** One page that finds IMG_1 in Day 1 and IMG_2 in Day 2. */
const FOUND: SearchPage = { matches: [1, 2].map((day) => ({ root: '/Photos', folder: `/Photos/Day ${day}`, name: `IMG_${day}`, permissions: 31, files: [listingEntry(30 + day, `/Photos/Day ${day}/IMG_${day}.JPG`)] })), scanned: 2, folder: '/Photos/Day 2', nextCursor: null, unreadable: [] }

/** The grid screen with a search over TREE whose pages never answer, or answer `page`, its grid stubbed at BEFORE. */
async function mountWithSearch(page?: SearchPage) {
	const fake = await fakeCullContext()
	const search = useSearch({
		tree: () => TREE,
		selected: () => null,
		openFolder: () => undefined,
		roots: () => ['/Photos'],
		scanning: () => false,
		announce: () => undefined,
		now: () => 0,
		schedule: () => () => undefined,
		fetchPage: () => (page === undefined ? new Promise(() => undefined) : Promise.resolve(page)),
	})
	const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined, search }
	const grid = gridStub()
	grid.calls.place = BEFORE
	const wrapper = mountInCullContext(GridScreen, { ...fake.context, folderTree }, { PhotoGrid: grid.component, GridToolbar: true, FilterBar: true, GridNotices: true, SelectionBar: true, CullEmptyState: true })
	/** Types the text and presses Enter. */
	const run = async (text: string) => {
		search.setText(text)
		search.submit()
		await flushPromises()
	}
	return { search, grid: grid.calls, run, wrapper }
}

describe('GridScreen with a search', () => {
	// spec: SEARCH-005.6, SEARCH-005.7
	it('turns the toolbar\'s file actions off with the reason while the results show, and on again in the folder', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		await run('img')
		const filesOff = () => wrapper.findComponent(GridToolbar).props('tasks').filesOff

		expect(filesOff()).toBe('Open the folder to delete or move. Search results only take decisions.')

		search.showInFolder(search.pictures.value[0]!)
		await flushPromises()

		expect(filesOff()).toBeNull()
	})

	// spec: BROWSE-002.18
	it('has the toolbar\'s mode label read Browse while the results show', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		const labelled = () => wrapper.findComponent(GridToolbar).props('modeView')
		expect(labelled()).toBe('cull')

		await run('img')
		expect(labelled()).toBe('browse')

		search.clear()
		await flushPromises()
		expect(labelled()).toBe('cull')
	})

	// spec: GRID-003.21, DELETE-003.18
	it('selects among the results with a selection bar that offers no move or delete', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		await run('img')

		search.selection.selectAll()
		await flushPromises()

		expect(wrapper.findComponent(GridToolbar).props('selection')).toEqual({ selecting: true, selected: 2 })
		expect(wrapper.findComponent(SelectionBar).props()).toMatchObject({ selected: 2, originalsProtected: true })
	})

	// spec: SEARCH-003.11
	it('gives the grid its place from before the search back when the search closes', async () => {
		const { search, grid, run } = await mountWithSearch()
		await run('day')

		search.clear()
		await flushPromises()

		expect(grid.restored).toEqual([null, BEFORE])
	})

	// spec: SEARCH-003.9
	it('opens a found folder at its start and shows the results where they were left by the chip', async () => {
		const { search, grid, run } = await mountWithSearch()
		await run('day')
		grid.place = RESULTS

		search.openFolder('/Photos/Day 2')
		await flushPromises()
		search.back()
		await flushPromises()
		search.clear()
		await flushPromises()

		expect(grid.restored).toEqual([null, null, RESULTS, null])
	})

	// spec: APP-006.6
	it('keeps the top bar shown while the search field is open', async () => {
		vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const { search, wrapper } = await mountWithSearch()
		search.openField()
		await flushPromises()

		wrapper.findComponent(PhotoGrid).vm.$emit('scroll', 200, 2000)
		wrapper.findComponent(PhotoGrid).vm.$emit('scroll', 300, 2000)
		await flushPromises()

		expect(wrapper.find('.grid-screen__bar--hidden').exists()).toBe(false)
	})
})
