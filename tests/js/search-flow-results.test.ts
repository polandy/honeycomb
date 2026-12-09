// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchMatch, SearchPage } from '../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { buildHierarchy } from '../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../src/search/search-flow.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const TREE = buildHierarchy(['/Photos'], [row({ fileId: 1, path: '/Photos/Day 1', photos: 2 }), row({ fileId: 2, path: '/Photos/Day 2', photos: 1 })])

/** The photo `name` found in `folder`, a JPEG with the file id, in a folder with the permission bits. */
const found = (folder: string, name: string, fileId: number, permissions = 31): SearchMatch => ({ root: '/Photos', folder, name, permissions, files: [listingEntry(fileId, `${folder}/${name}.jpg`)] })

/** A search over TREE whose pages the test answers; it records the folders it opens. */
function search() {
	const answers: ((page: Partial<SearchPage>) => Promise<void>)[] = []
	const signals: AbortSignal[] = []
	const opened: [string, number | undefined][] = []
	const flow = useSearch({
		tree: () => TREE,
		selected: () => null,
		openFolder: (path, fileId) => opened.push([path, fileId]),
		roots: () => ['/Photos'],
		scanning: () => false,
		announce: () => {},
		now: () => 0,
		schedule: () => () => {},
		fetchPage: (_request, signal) => new Promise((resolve) => {
			signals.push(signal)
			answers.push(async (page) => {
				resolve({ matches: [], scanned: 0, folder: '/Photos/Day 1', nextCursor: null, unreadable: [], ...page })
				await flushPromises()
			})
		}),
	})
	/** Types the text and presses Enter. */
	const run = (text: string) => {
		flow.setText(text)
		flow.submit()
	}
	return { flow, run, opened, signals, answer: (page: Partial<SearchPage>) => answers.at(-1)!(page) }
}

describe('useSearch with its results', () => {
	// spec: SEARCH-005.4
	it('gives each result folder\'s permissions once, so a decision on a result is gated as in its folder', async () => {
		const { flow, run, answer } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11, 1), found('/Photos/Day 1', 'IMG_2', 12, 1), found('/Photos/Day 2', 'IMG_1', 21)] })

		expect(flow.access.value).toEqual({ folders: [{ path: '/Photos/Day 1', permissions: 1 }, { path: '/Photos/Day 2', permissions: 31 }] })
	})

	// spec: GRID-003.21
	it('selects among the results and ends selection mode with a new query', async () => {
		const { flow, run, answer } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11), found('/Photos/Day 2', 'IMG_1', 21)] })

		flow.selection.selectAll()
		expect(flow.selection.selected.value).toEqual(flow.pictures.value)

		run('img_1')
		await flushPromises()
		expect(flow.selection.selecting.value).toBe(false)
		expect(flow.selection.selected.value).toEqual([])
	})

	it('shows the found photos as pictures in the walk order', async () => {
		const { flow, run, answer } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11), found('/Photos/Day 1', 'IMG_2', 12)], nextCursor: 'c1' })
		await answer({ matches: [found('/Photos/Day 2', 'IMG_1', 21)] })

		expect(flow.pictures.value.map((picture) => `${picture.folder}/${picture.baseName}`)).toEqual(['/Photos/Day 1/IMG_1', '/Photos/Day 1/IMG_2', '/Photos/Day 2/IMG_1'])
		expect(flow.showing.value).toBe(true)
	})

	// spec: SEARCH-003.9
	it('opens a found folder with the results put aside while the run continues, and comes back to them', async () => {
		const { flow, run, answer, opened, signals } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11)], nextCursor: 'c1' })

		flow.openFolder('/Photos/Day 2')

		expect(opened).toEqual([['/Photos/Day 2', undefined]])
		expect(flow.showing.value).toBe(false)
		expect(flow.away.value).toBe(true)
		expect(flow.query.value).toBe('img')
		expect(signals.at(-1)!.aborted).toBe(false)
		await answer({ matches: [found('/Photos/Day 2', 'IMG_1', 21)] })
		expect(flow.pictures.value).toHaveLength(2)
		expect(flow.status.value.state).toBe('done')

		flow.back()

		expect(flow.showing.value).toBe(true)
		expect(flow.away.value).toBe(false)
	})

	// spec: SEARCH-003.8
	it('shows a result in its folder with the photo focused, the results put aside', async () => {
		const { flow, run, answer, opened } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11), found('/Photos/Day 2', 'IMG_1', 21)] })

		flow.showInFolder(flow.pictures.value[1]!)

		expect(opened).toEqual([['/Photos/Day 2', 21]])
		expect(flow.away.value).toBe(true)
	})

	it('keeps the place the results were left at until they show again for a new query', async () => {
		const { flow, run, answer } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11)] })
		flow.place.value = { anchor: 11, offset: 40, focused: 11 }
		flow.openFolder('/Photos/Day 2')

		flow.back()
		expect(flow.place.value).toEqual({ anchor: 11, offset: 40, focused: 11 })

		flow.openFolder('/Photos/Day 2')
		run('imgs')
		expect(flow.away.value).toBe(false)
		expect(flow.place.value).toBeNull()
	})

	it('shows nothing and is not away once the search closes', async () => {
		const { flow, run, answer } = search()
		run('img')
		await answer({ matches: [found('/Photos/Day 1', 'IMG_1', 11)] })
		flow.openFolder('/Photos/Day 2')

		flow.clear()

		expect(flow.away.value).toBe(false)
		expect(flow.showing.value).toBe(false)
		expect(flow.pictures.value).toEqual([])
	})
})
