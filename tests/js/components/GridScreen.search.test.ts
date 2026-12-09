// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import GridScreen from '../../../src/components/GridScreen.vue'
import { buildHierarchy } from '../../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../../src/search/search-flow.ts'
import { gridStub } from '../app-cull.ts'
import { fakeCullContext, mountInCullContext } from '../cull-context-fake.ts'
import { row } from '../logic/folder-fixtures.ts'

const TREE = buildHierarchy(['/Photos'], [row({ fileId: 1, path: '/Photos/Day 1', photos: 2 }), row({ fileId: 2, path: '/Photos/Day 2', photos: 1 })])
const BEFORE = { anchor: 1, offset: 40, focused: 2 }
const RESULTS = { anchor: 11, offset: 0, focused: 12 }

/** The grid screen with a search over TREE whose pages never answer, its grid stubbed at BEFORE. */
async function mountWithSearch() {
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
		fetchPage: () => new Promise(() => undefined),
	})
	const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, end: ref(null), step: () => undefined, focus: () => undefined, search }
	const grid = gridStub()
	grid.calls.place = BEFORE
	mountInCullContext(GridScreen, { ...fake.context, folderTree }, { PhotoGrid: grid.component, GridToolbar: true, FilterBar: true, GridNotices: true, SelectionBar: true, CullEmptyState: true })
	/** Types the text and presses Enter. */
	const run = async (text: string) => {
		search.setText(text)
		search.submit()
		await flushPromises()
	}
	return { search, grid: grid.calls, run }
}

describe('GridScreen with a search', () => {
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
})
