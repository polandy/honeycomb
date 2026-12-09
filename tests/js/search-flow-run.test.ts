// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchPage, SearchPageRequest } from '../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { buildHierarchy } from '../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../src/search/search-flow.ts'
import { row } from './logic/folder-fixtures.ts'

const TREE = buildHierarchy(['/Photos'], [
	row({ fileId: 1, path: '/Photos/2025/Dolomites', photos: 400 }),
	row({ fileId: 2, path: '/Photos/2026/Dolomites', photos: 500 }),
	row({ fileId: 3, path: '/Photos/2026/Garda', photos: 100 }),
])

/** A page the test answers by hand. */
interface Asked {
	readonly request: SearchPageRequest
	readonly signal: AbortSignal
	answer(page: Partial<SearchPage>): Promise<void>
}

const photos = (count: number) => Array.from({ length: count }, (_, i) => ({ root: '/Photos', folder: '/Photos/2026/Garda', permissions: 31, name: `IMG_${i}`, files: [] }))

/** A search over TREE whose pages, clock, debounce and scanning the test controls; it records the announcements. */
function search(selected: string | null = '/Photos/2026') {
	const asked: Asked[] = []
	const announced: string[] = []
	const scanning = ref(false)
	let clock = 0
	const timers: (() => void)[] = []
	const flow = useSearch({
		tree: () => TREE,
		selected: () => selected,
		openFolder: () => {},
		roots: () => ['/Photos'],
		scanning: () => scanning.value,
		announce: (text) => announced.push(text),
		now: () => clock,
		schedule: (run) => {
			timers.push(run)
			return () => {}
		},
		fetchPage: (request, signal) => new Promise((resolve) => {
			asked.push({
				request,
				signal,
				answer: async (page) => {
					resolve({ matches: [], scanned: 0, folder: '/Photos/2026/Garda', nextCursor: null, unreadable: [], ...page })
					await flushPromises()
				},
			})
		}),
	})
	/** Types the text and presses Enter. */
	const run = (text: string) => {
		flow.setText(text)
		flow.submit()
	}
	return { flow, asked, announced, scanning, run, tick: (ms: number) => (clock += ms), last: () => asked.at(-1)! }
}

describe('useSearch with its run', () => {
	// spec: SEARCH-002.1
	it('runs the query over the library and shows its status against the library\'s photos', async () => {
		const { flow, run, last } = search()

		run('dolo')
		expect(last().request).toEqual({ q: 'dolo', root: null, path: null, cursor: null })
		await last().answer({ matches: photos(3), scanned: 260, nextCursor: 'c1' })

		expect(flow.status.value).toEqual({ state: 'running', first: 'Searching 260 of 1,000 photos… · 3 photos and 2 folders found', second: 'in /Photos/2026/Garda', percent: 26 })
		expect(flow.photos.value).toHaveLength(3)
	})

	// spec: SEARCH-002.2
	it('marks the total "~" while a root is scanning', async () => {
		const { flow, run, scanning } = search()
		scanning.value = true

		run('dolo')

		expect(flow.status.value.first).toBe('Searching 0 of ~1,000 photos… · 2 folders found')
		scanning.value = false
		expect(flow.status.value.first).toBe('Searching 0 of 1,000 photos… · 2 folders found')
	})

	it('runs This folder in the selected folder against its photos', () => {
		const { flow, run, last } = search('/Photos/2026')
		flow.setScope('folder')

		run('garda')

		expect(last().request).toEqual({ q: 'garda', root: '/Photos', path: '/Photos/2026', cursor: null })
		expect(flow.status.value.first).toBe('Searching 0 of 600 photos… · 1 folder found')
	})

	it('runs This folder on a selected root as the whole root', () => {
		const { flow, run, last } = search('/Photos')
		flow.setScope('folder')

		run('garda')

		expect(last().request).toEqual({ q: 'garda', root: '/Photos', path: null, cursor: null })
	})

	// spec: SEARCH-002.10
	it('keeps the results stale from the new query until its first page answers', async () => {
		const { flow, run, asked, last } = search()
		run('dol')
		await last().answer({ matches: photos(4), nextCursor: 'c1' })

		run('dolo')
		expect(asked[0]!.signal.aborted).toBe(true)
		expect(flow.stale.value).toBe(true)
		expect(flow.photos.value).toHaveLength(4)
		await last().answer({ matches: photos(1), nextCursor: 'c2' })

		expect(flow.stale.value).toBe(false)
		expect(flow.photos.value).toHaveLength(1)
	})

	// spec: SEARCH-001.4, SEARCH-002.10
	it('runs again when the scope changes during a search', () => {
		const { flow, run, asked } = search()
		run('dolo')

		flow.setScope('folder')

		expect(asked[0]!.signal.aborted).toBe(true)
		expect(asked.map((each) => each.request.path)).toEqual([null, '/Photos/2026'])
	})

	// spec: SEARCH-002.11
	it('starts no run for one character left and stops the one in flight, keeping its results', async () => {
		const { flow, run, asked, last } = search()
		run('do')
		await last().answer({ matches: photos(2), nextCursor: 'c1' })

		flow.setText('d')
		flow.submit()

		expect(asked).toHaveLength(2)
		expect(last().signal.aborted).toBe(true)
		expect(flow.stale.value).toBe(true)
		expect(flow.photos.value).toHaveLength(2)
	})

	it('drops the run and its results when the search closes', async () => {
		const { flow, run, last } = search()
		run('do')
		await last().answer({ matches: photos(2), nextCursor: 'c1' })

		flow.clear()

		expect(last().signal.aborted).toBe(true)
		expect(flow.photos.value).toEqual([])
		expect(flow.status.value.state).toBe('idle')
	})

	// spec: SEARCH-002.5
	it('stops on Stop and on Esc while running, keeping the results', async () => {
		const { flow, run, last } = search()
		run('dolo')
		await last().answer({ matches: photos(1), scanned: 10, nextCursor: 'c1' })

		expect(flow.escape()).toBe(true)
		expect(flow.status.value.state).toBe('stopped')
		expect(flow.photos.value).toHaveLength(1)
		expect(flow.open.value).toBe(true)
		flow.rest()
		flow.stop()
		expect(flow.status.value.first).toBe('Stopped · searched 10 of 1,000 photos · 3 found')
	})

	// spec: SEARCH-003.11, KEYS-001.16
	it('closes on the second Esc, empties the field, and the third Esc is not the search\'s', async () => {
		const { flow, run, last, asked } = search()
		run('dolo')
		await last().answer({ matches: photos(1), scanned: 10, nextCursor: 'c1' })
		flow.escape()
		const requests = asked.length

		expect(flow.escape()).toBe(true)

		expect(flow.open.value).toBe(false)
		expect(flow.text.value).toBe('')
		expect(flow.photos.value).toEqual([])
		expect(asked).toHaveLength(requests)
		expect(flow.escape()).toBe(false)
	})

	it('closes the field opened by / on Esc before a run', () => {
		const { flow } = search()
		flow.openField()

		expect(flow.escape()).toBe(true)
		expect(flow.fieldOpen.value).toBe(false)
	})

	// spec: SEARCH-002.4
	it('offers the whole library after an empty run in This folder', async () => {
		const { flow, run, last } = search('/Photos/2026')
		flow.setScope('folder')
		run('xyzzy')
		await last().answer({})

		expect(flow.empty.value).toBe(true)
		flow.searchLibrary()

		expect(flow.scope.value).toBe('library')
		expect(last().request).toEqual({ q: 'xyzzy', root: null, path: null, cursor: null })
		expect(flow.empty.value).toBe(false)
	})

	it('is not empty while it runs or with a folder found', async () => {
		const { flow, run, last } = search()
		run('xyzzy')
		expect(flow.empty.value).toBe(false)
		await last().answer({})
		expect(flow.empty.value).toBe(true)
		run('garda')
		await last().answer({})
		expect(flow.empty.value).toBe(false)
	})

	// spec: SEARCH-002.13, APP-005.8
	it('announces the start, each quarter once and the end\'s first line, and nothing else', async () => {
		const { run, last, announced, tick } = search()

		run('garda')
		await last().answer({ scanned: 100, nextCursor: 'c1' })
		await last().answer({ scanned: 200, matches: photos(1), nextCursor: 'c2' })
		await last().answer({ scanned: 100, nextCursor: 'c3' })
		await last().answer({ scanned: 110, nextCursor: 'c4' })
		await last().answer({ scanned: 300, nextCursor: 'c5' })
		tick(2_000)
		await last().answer({ scanned: 190 })

		expect(announced).toEqual([
			'Searching',
			'25 % searched · 1 photo and 1 folder found',
			'50 % searched · 1 photo and 1 folder found',
			'75 % searched · 1 photo and 1 folder found',
			'Search finished · 1 photo and 1 folder · 2.0 s',
		])
	})

	it('announces a quarter once across Stop and Search the rest, and the start again', async () => {
		const { flow, run, last, announced } = search()
		run('garda')
		await last().answer({ scanned: 300, nextCursor: 'c1' })
		flow.stop()
		flow.rest()
		await last().answer({ scanned: 10 })

		expect(announced).toEqual(['Searching', '25 % searched · 1 folder found', 'Stopped · searched 300 of 1,000 photos · 1 found', 'Searching', 'Search finished · 1 folder · 0.0 s'])
	})

	// spec: SEARCH-002.7
	it('tries the unreadable folders again', async () => {
		const { flow, run, last } = search()
		run('garda')
		await last().answer({ unreadable: [{ path: '/Photos/2025', reason: 'unavailable' }] })
		expect(flow.status.value.state).toBe('partial')
		expect(flow.unreadable.value).toEqual([{ path: '/Photos/2025', reason: 'unavailable' }])

		flow.retry()

		expect(last().request).toEqual({ q: 'garda', root: '/Photos', path: '/Photos/2025', cursor: null })
	})
})
