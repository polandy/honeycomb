// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchPageRequest } from '../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { buildHierarchy } from '../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../src/search/search-flow.ts'
import { row } from './logic/folder-fixtures.ts'

const TREE = buildHierarchy(['/Photos'], [row({ fileId: 1, path: '/Photos/Day 1', photos: 2 }), row({ fileId: 2, path: '/Photos/Day 2', photos: 1 })])

/** A search with the folder Day 1 selected, over a history whose shown entry the test sets. */
function search() {
	const selected = ref<string | null>('/Photos/Day 1')
	const requests: SearchPageRequest[] = []
	const flush = vi.fn(async () => undefined)
	const location = { number: 0, entry: () => location.number, back: vi.fn() }
	const flow = useSearch({
		tree: () => TREE,
		selected: () => selected.value,
		openFolder: (path) => void (selected.value = path),
		roots: () => ['/Photos'],
		scanning: () => false,
		announce: () => undefined,
		schedule: () => () => undefined,
		flush,
		location,
		fetchPage: async (request) => {
			requests.push(request)
			return { matches: [], scanned: 0, folder: '', nextCursor: null, unreadable: [] }
		},
	})
	/** Types the text and presses Enter. */
	const run = async (text: string) => {
		flow.setText(text)
		flow.submit()
		await flushPromises()
	}
	return { flow, run, selected, requests, flush, location }
}

describe('useSearch and its address', () => {
	// spec: BROWSE-006.2
	it('names the shown results and the folder they were searched in, nothing while a folder shows', async () => {
		const { flow, run } = search()
		expect(flow.address.value).toBeNull()

		await run('day')
		expect(flow.address.value).toEqual({ query: 'day', folder: null })
		flow.setScope('folder')
		expect(flow.address.value).toEqual({ query: 'day', folder: '/Photos/Day 1' })

		flow.openFolder('/Photos/Day 2')
		expect(flow.address.value).toBeNull()
		flow.back()
		expect(flow.address.value).toEqual({ query: 'day', folder: '/Photos/Day 1' })
		expect(flow.folderName.value).toBe('Day 1')
	})

	it('searches This folder in the folder open now when a new query starts behind the results', async () => {
		const { flow, run } = search()
		await run('day')
		flow.setScope('folder')
		flow.openFolder('/Photos/Day 2')

		await run('days')

		expect(flow.address.value).toEqual({ query: 'days', folder: '/Photos/Day 2' })
	})

	// spec: BROWSE-006.17
	it('runs the search of an address in its folder once the waiting writes are sent, without the filters of another one', async () => {
		const { flow, run, requests, flush } = search()
		await run('img')
		flow.filterChoice.setFlags(new Set(['picked']))
		flush.mockClear()

		flow.openAt({ query: 'day', folder: '/Photos/Day 2' })
		await flushPromises()

		expect(flush).toHaveBeenCalledTimes(1)
		expect(requests.at(-1)).toMatchObject({ q: 'day', path: '/Photos/Day 2' })
		expect([flow.text.value, flow.scope.value, flow.showing.value, flow.fieldOpen.value]).toEqual(['day', 'folder', true, true])
		expect(flow.filterChoice.activeFilters.value).toBe(0)
		// The browser tells one step twice, so results that already show are shown again.
		flow.showAgain()
		expect(flow.fieldOpen.value).toBe(true)
		expect(flow.shows({ query: 'day', folder: '/Photos/Day 2' })).toBe(true)
		expect(flow.shows({ query: 'day', folder: null })).toBe(false)
	})

	// spec: BROWSE-006.6
	it('goes a step back by the chip when the entry before is the results, else shows them itself', async () => {
		const { flow, run, location } = search()
		location.number = 1
		await run('day')
		flow.written(true)
		flow.openFolder('/Photos/Day 2')
		location.number = 2

		flow.back()
		// A second press before the browser took the step does not go past the results.
		flow.back()
		expect(location.back).toHaveBeenCalledTimes(1)
		expect(flow.away.value).toBe(true)

		location.number = 3
		flow.back()
		expect(location.back).toHaveBeenCalledTimes(1)
		expect(flow.showing.value).toBe(true)
	})

	// spec: BROWSE-006.5, BROWSE-006.6
	it('stays behind the chip for a later folder entry and closes for one from before it', async () => {
		const { flow, run, location } = search()
		location.number = 1
		await run('day')
		flow.written(true)

		location.number = 2
		flow.followFolder()
		expect([flow.open.value, flow.away.value]).toEqual([true, true])

		location.number = 0
		flow.followFolder()
		expect([flow.open.value, flow.text.value]).toEqual([false, ''])
	})
})
