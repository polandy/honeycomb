// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchPage } from '../../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import FilterBar from '../../../src/components/FilterBar.vue'
import GridScreen from '../../../src/components/GridScreen.vue'
import GridToolbar from '../../../src/components/GridToolbar.vue'
import PhotoGrid from '../../../src/components/PhotoGrid.vue'
import SearchResults from '../../../src/components/SearchResults.vue'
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
		narrow: fake.context.cull.narrow,
		fetchPage: () => (page === undefined ? new Promise(() => undefined) : Promise.resolve(page)),
	})
	const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined, search }
	const grid = gridStub()
	grid.calls.place = BEFORE
	const mountScreen = () => mountInCullContext(GridScreen, { ...fake.context, folderTree }, { PhotoGrid: grid.component, GridToolbar: true, FilterBar: true, GridNotices: true, SelectionBar: true, CullEmptyState: true })
	const wrapper = mountScreen()
	/** Types the text and presses Enter. */
	const run = async (text: string) => {
		search.setText(text)
		search.submit()
		await flushPromises()
	}
	return { search, grid: grid.calls, run, wrapper, mountScreen, cull: fake.context.cull }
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

	// spec: SEARCH-003.5, SEARCH-003.18
	it('narrows the photo results by the toolbar\'s flag chips, counts the found photos and leaves the folder\'s filters alone', async () => {
		const { search, run, wrapper, cull } = await mountWithSearch(FOUND)
		await run('img')
		cull.adopt(search.pictures.value, search.access.value)
		cull.decide({ kind: 'flag', flag: 'rejected' }, [search.pictures.value[1]!])
		const toolbar = () => wrapper.findComponent(GridToolbar)
		const folderFlags = cull.filters.value.flags
		await flushPromises()
		expect(toolbar().props('view')).toMatchObject({ flags: new Set(), flagCounts: { picked: 0, unflagged: 1, rejected: 1 }, activeFilters: 0, pageView: 'browse' })
		expect(toolbar().props('progress')).toEqual({ decided: 1, total: 2, shown: null, found: true })
		expect(wrapper.findComponent(PhotoGrid).props('keepsPlace')).toBe(false)

		toolbar().vm.$emit('update:flags', new Set(['rejected']))
		await flushPromises()

		expect(wrapper.findComponent(PhotoGrid).props('pictures')).toEqual([search.pictures.value[1]])
		expect(wrapper.findComponent(PhotoGrid).props('keepsPlace')).toBe(true)
		expect(toolbar().props('view')).toMatchObject({ flags: new Set(['rejected']), activeFilters: 1 })
		expect(toolbar().props('progress')).toEqual({ decided: 1, total: 2, shown: 1, found: true })
		expect(cull.filters.value.flags).toBe(folderFlags)

		search.clear()
		await flushPromises()
		expect(toolbar().props('view').flags).toBe(folderFlags)
		expect(toolbar().props('progress').found).toBeUndefined()
	})

	it('opens the filter bar over the results with their folders and counts', async () => {
		const { search, run, wrapper, cull } = await mountWithSearch(FOUND)
		await run('img')
		wrapper.findComponent(GridToolbar).vm.$emit('update:filtersOpen', true)
		await flushPromises()
		const bar = wrapper.findComponent(FilterBar)
		expect(bar.props()).toMatchObject({ filters: search.filterChoice.filters.value, folders: ['/Photos/Day 1', '/Photos/Day 2'], shown: 2, total: 2 })
		expect(bar.props('folderSet')).toBeUndefined()

		bar.vm.$emit('update:filters', { ...search.filterChoice.filters.value, folders: new Set(['/Photos/Day 2']) })
		await flushPromises()

		expect(search.filtered.value).toEqual([search.pictures.value[1]])
		expect(cull.filters.value.folders.size).toBe(0)
	})

	// spec: SEARCH-003.21
	it('tells the filter bar that the results have no EXIF, unlike the folder photos', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		await run('img')
		wrapper.findComponent(GridToolbar).vm.$emit('update:filtersOpen', true)
		await flushPromises()
		expect(wrapper.findComponent(FilterBar).props('withoutExif')).toBe(true)

		search.clear()
		await flushPromises()

		expect(wrapper.findComponent(FilterBar).props('withoutExif')).toBe(false)
	})

	it('keeps the chip of a chosen folder that a refined query no longer finds', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		await run('img')
		wrapper.findComponent(GridToolbar).vm.$emit('update:filtersOpen', true)
		search.filterChoice.filters.value = { ...search.filterChoice.filters.value, folders: new Set(['/Photos/Gone']) }
		await flushPromises()

		expect(wrapper.findComponent(FilterBar).props('folders')).toEqual(['/Photos/Day 1', '/Photos/Day 2', '/Photos/Gone'])
	})

	// spec: SEARCH-003.15
	it('offers every found photo again when the filters hide them all', async () => {
		const { search, run, wrapper } = await mountWithSearch(FOUND)
		await run('img')
		wrapper.findComponent(GridToolbar).vm.$emit('update:flags', new Set(['rejected']))
		await flushPromises()
		const shown = () => wrapper.findComponent(SearchResults)
		expect(shown().props()).toMatchObject({ filteredOut: true, photos: 0, empty: false })
		expect(wrapper.find('.search-tail').exists()).toBe(false)

		shown().vm.$emit('showAllFound')
		await flushPromises()

		expect(search.filtered.value).toHaveLength(2)
		expect(shown().props()).toMatchObject({ filteredOut: false, photos: 2 })
		expect(wrapper.find('.search-tail').text()).toBe('End of the results')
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

	// spec: BROWSE-006.6
	it('shows the results where they were left when the found folder\'s progress took the screen\'s place at once', async () => {
		const { search, grid, run, wrapper, mountScreen } = await mountWithSearch()
		await run('day')
		grid.place = RESULTS

		search.openFolder('/Photos/Day 2')
		wrapper.unmount()
		search.back()
		mountScreen()
		await flushPromises()

		expect(grid.restored).toEqual([null, RESULTS])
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
