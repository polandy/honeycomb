// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { buildHierarchy } from '../../src/logic/folder-hierarchy.ts'
import { useSearch } from '../../src/search/search-flow.ts'
import { row } from './logic/folder-fixtures.ts'

const TREE = buildHierarchy(['/Photos'], [
	row({ fileId: 1, path: '/Photos/2025/2025-08-01 Dolomites', photos: 40 }),
	row({ fileId: 2, path: '/Photos/2026/2026-10-12 Dolomites', photos: 120 }),
	row({ fileId: 3, path: '/Photos/2026/Garda', photos: 80 }),
])

/** A search over TREE with a scheduler the test runs by hand. */
function search(selected: string | null = '/Photos/2026') {
	const timers: { run: () => void, ms: number, cancelled: boolean }[] = []
	const openFolder = vi.fn()
	const chosen = ref(selected)
	const flow = useSearch({
		tree: () => TREE,
		selected: () => chosen.value,
		openFolder,
		roots: () => ['/Photos'],
		scanning: () => false,
		announce: () => {},
		fetchPage: () => new Promise(() => {}),
		schedule: (run, ms) => {
			const timer = { run, ms, cancelled: false }
			timers.push(timer)
			return () => (timer.cancelled = true)
		},
	})
	/** Runs every timer still waiting. */
	const elapse = () => timers.filter((timer) => !timer.cancelled).forEach((timer) => {
		timer.cancelled = true
		timer.run()
	})
	return { flow, timers, elapse, openFolder, chosen }
}

const paths = (flow: ReturnType<typeof useSearch>) => flow.folders.value.map((match) => match.path)

describe('useSearch', () => {
	it('is closed with an empty field', () => {
		const { flow } = search()

		expect(flow.open.value).toBe(false)
		expect(flow.query.value).toBe('')
		expect(flow.scope.value).toBe('library')
		expect(flow.folders.value).toEqual([])
	})

	// spec: SEARCH-001.11
	it('starts 250 ms after the last keystroke, and not for the text before it', () => {
		const { flow, timers, elapse } = search()

		flow.setText('do')
		flow.setText('dol')

		expect(timers.map((timer) => [timer.ms, timer.cancelled])).toEqual([[250, true], [250, false]])
		expect(flow.open.value).toBe(false)
		elapse()
		expect(flow.query.value).toBe('dol')
		expect(flow.open.value).toBe(true)
	})

	// spec: SEARCH-001.11
	it('starts at once on Enter and drops the waiting start', () => {
		const { flow, timers } = search()

		flow.setText('dol')
		flow.submit()

		expect(flow.query.value).toBe('dol')
		expect(timers.every((timer) => timer.cancelled)).toBe(true)
	})

	// spec: SEARCH-001.6
	it('starts nothing for one character, not even on Enter', () => {
		const { flow, timers } = search()

		flow.setText(' d ')
		flow.submit()

		expect(timers).toEqual([])
		expect(flow.open.value).toBe(false)
		expect(flow.folders.value).toEqual([])
	})

	it('trims the text it searches for', () => {
		const { flow } = search()

		flow.setText('  dolo ')
		flow.submit()

		expect(flow.query.value).toBe('dolo')
	})

	// spec: SEARCH-001.7
	it('finds the folders by name at once when it starts', () => {
		const { flow } = search()

		flow.setText('dolo')
		flow.submit()

		expect(paths(flow)).toEqual(['/Photos/2025/2025-08-01 Dolomites', '/Photos/2026/2026-10-12 Dolomites'])
	})

	it('keeps the previous results, stale, with one character left', () => {
		const { flow, timers } = search()
		flow.setText('dolo')
		flow.submit()

		flow.setText('d')

		expect(flow.open.value).toBe(true)
		expect(flow.stale.value).toBe(true)
		expect(paths(flow)).toHaveLength(2)
		expect(timers.every((timer) => timer.cancelled)).toBe(true)
	})

	it('closes with an empty field and drops a waiting start', () => {
		const { flow, elapse } = search()
		flow.setText('dolo')
		flow.submit()
		flow.setText('garda')

		flow.setText('')
		elapse()

		expect(flow.open.value).toBe(false)
		expect(flow.query.value).toBe('')
	})

	// spec: SEARCH-001.4
	it('restarts in the selected folder when the scope turns to This folder', () => {
		const { flow } = search('/Photos/2026')
		flow.setText('dolo')
		flow.submit()

		flow.setScope('folder')

		expect(flow.scope.value).toBe('folder')
		expect(flow.folderName.value).toBe('2026')
		expect(paths(flow)).toEqual(['/Photos/2026/2026-10-12 Dolomites'])
	})

	it('finds no folder in This folder while the tree has no folder selected', () => {
		const { flow } = search(null)
		flow.setText('dolo')
		flow.submit()

		flow.setScope('folder')

		expect(flow.folderScope.value).toBe(false)
		expect(flow.folderName.value).toBeNull()
		expect(flow.folders.value).toEqual([])
	})

	it('shows five folder rows until all are asked for, and five again for a new query', () => {
		const many = buildHierarchy(['/P'], Array.from({ length: 7 }, (_, i) => row({ fileId: i, root: '/P', path: `/P/Dolo ${i}`, photos: 1 })))
		const flow = useSearch({ tree: () => many, selected: () => null, openFolder: () => {}, roots: () => ['/Photos'], scanning: () => false, announce: () => {}, fetchPage: () => new Promise(() => {}), schedule: () => () => {} })
		flow.setText('dolo')
		flow.submit()

		expect(flow.shownFolders.value).toHaveLength(5)
		flow.showAllFolders()
		expect(flow.shownFolders.value).toHaveLength(7)
		flow.setText('dolo 1')
		flow.submit()
		flow.setText('dolo')
		flow.submit()
		expect(flow.shownFolders.value).toHaveLength(5)
	})

	it('opens the field on a phone and closes it with the search', () => {
		const { flow } = search()

		flow.openField()
		expect(flow.fieldOpen.value).toBe(true)
		flow.setText('dolo')
		flow.submit()
		flow.clear()

		expect(flow.fieldOpen.value).toBe(false)
		expect(flow.text.value).toBe('')
		expect(flow.open.value).toBe(false)
	})

	// spec: SEARCH-003.9
	it('folds the phone field away while a found folder shows, and opens it again with the results', () => {
		const { flow } = search()
		flow.openField()
		flow.setText('dolo')
		flow.submit()

		flow.openFolder('/Photos/2026/2026-10-12 Dolomites')
		expect(flow.fieldOpen.value).toBe(false)
		expect(flow.text.value).toBe('dolo')
		flow.back()

		expect(flow.fieldOpen.value).toBe(true)
		expect(flow.showing.value).toBe(true)
	})

	// spec: KEYS-001.14
	it('asks the field for the focus when it opens, until the field took it', () => {
		const { flow } = search()
		expect(flow.focusAsked.value).toBe(false)

		flow.openField()
		expect(flow.focusAsked.value).toBe(true)
		flow.fieldFocused()

		expect(flow.focusAsked.value).toBe(false)
		expect(flow.fieldOpen.value).toBe(true)
	})

	it('opens a found folder in Browse and keeps the search open', () => {
		const { flow, openFolder } = search()
		flow.setText('dolo')
		flow.submit()

		flow.openFolder('/Photos/2026/2026-10-12 Dolomites')

		expect(openFolder).toHaveBeenCalledWith('/Photos/2026/2026-10-12 Dolomites')
		expect(flow.open.value).toBe(true)
		expect(flow.text.value).toBe('dolo')
	})
})
