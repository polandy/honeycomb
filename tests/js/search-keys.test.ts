// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecisionIntent } from '../../src/logic/decision-change.ts'
import type { HotkeyHandlers } from '../../src/shared/hotkeys-flow.ts'

import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useSelectionMode } from '../../src/grid/selection-mode.ts'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../src/logic/pairing.ts'
import { searchHotkeys } from '../../src/search/search-keys.ts'
import { listingEntry } from './logic/listing-entries.ts'

const RESULTS = pairPictures([1, 2, 3].map((fileId) => listingEntry(fileId, `/Found/IMG_${fileId}.JPG`)), DEFAULT_PAIRING_SETTINGS)

/** The keys over results the test sets up; it records what they do. */
function keys(shown: boolean, overResults: boolean, count = 3) {
	const done: string[] = []
	const record = (name: string) => () => void done.push(name)
	const loupe: HotkeyHandlers = { next: record('loupe next'), close: record('loupe close'), zoom: record('loupe zoom'), decide: () => void done.push('loupe decide'), tag: record('loupe tag'), compare: record('loupe compare'), delete: record('loupe delete'), move: record('loupe move') }
	const view = RESULTS.slice(0, count)
	const selection = useSelectionMode(() => view, () => 0)
	const filtersOpen = ref(false)
	const handlers = searchHotkeys({
		shown: () => shown,
		overResults: () => overResults,
		loupe: () => loupe,
		grid: () => ({ focusedIndex: () => 1, step: (move) => done.push(`step ${move}`), reveal: () => undefined, jumpSeries: () => undefined }),
		view: () => view,
		selection,
		common: () => ({ rating: 0, colourLabel: null, flag: 'unflagged', keepRaw: false, canKeepRaw: false }),
		decide: (intent: DecisionIntent, chosen) => done.push(`decide ${intent.kind} ${chosen.map((picture) => picture.baseName).join(',')}`),
		openLoupe: (index) => done.push(`open ${index}`),
		openTags: (chosen) => done.push(`tags ${chosen.map((picture) => picture.baseName).join(',')}`) > 0,
		toggleFullscreen: record('fullscreen'),
		undo: record('undo'),
		redo: record('redo'),
		shortcuts: record('shortcuts'),
		filtersOpen,
		toggleFiltersOff: record('filters off'),
		search: { escape: () => done.push('search escape') > 0, openField: record('search field') },
	})
	return { handlers, done, selection, filtersOpen }
}

/** The file actions, which stay in a folder (SEARCH-005.6). */
const FILE_KEYS = ['delete', 'move', 'review-rejects', 'compare', 'pick-rest']

describe('searchHotkeys', () => {
	it('leaves the keys to the folder while no result shows', () => {
		expect(keys(false, false).handlers).toBeNull()
	})

	// spec: SEARCH-003.6
	it('moves the focus over the results and opens the loupe on the focused one', () => {
		const { handlers, done } = keys(true, false)

		handlers!.next!()
		handlers!.down!()
		handlers!.loupe!()

		expect(done).toEqual(['step next', 'step down', 'open 1'])
	})

	it('opens no loupe without a photo result', () => {
		expect(keys(true, false, 0).handlers!.loupe!()).toBe(false)
	})

	// spec: SEARCH-005.1
	it('decides the focused result in place, undoes and tags it, and offers no file action', () => {
		const { handlers, done } = keys(true, false)

		handlers!.decide!({ kind: 'flag', flag: 'rejected' }, false)
		handlers!.undo!()
		handlers!.redo!()
		handlers!.tag!()

		expect(done).toEqual(['decide flag IMG_2', 'undo', 'redo', 'tags IMG_2'])
		expect(Object.keys(handlers!).filter((key) => FILE_KEYS.includes(key))).toEqual([])
	})

	// spec: GRID-003.21
	it('decides the selected results in selection mode', () => {
		const { handlers, done, selection } = keys(true, false)
		selection.selectAll()

		handlers!.decide!({ kind: 'rating', rating: 3 }, false)

		expect(done).toEqual(['decide rating IMG_1,IMG_2,IMG_3'])
	})

	it('opens and closes the filter bar, turns the filters off and focuses the field', () => {
		const { handlers, done, filtersOpen } = keys(true, false)

		handlers!['filter-bar']!()
		expect(filtersOpen.value).toBe(true)
		handlers!['filter-bar']!()
		expect(filtersOpen.value).toBe(false)
		handlers!['filters-off']!()
		handlers!.search!()

		expect(done).toEqual(['filters off', 'search field'])
	})

	// spec: KEYS-001.16
	it('closes the filter bar first, then selection mode, then hands Esc to the search', () => {
		const { handlers, done, selection, filtersOpen } = keys(true, false)
		filtersOpen.value = true
		selection.setSelecting(true)

		expect(handlers!.close!()).toBe(true)
		expect([filtersOpen.value, selection.selecting.value, done]).toEqual([false, true, []])
		handlers!.close!()
		expect([selection.selecting.value, done]).toEqual([false, []])
		expect(handlers!.close!()).toBe(true)
		expect(done).toEqual(['search escape'])
	})

	// spec: SEARCH-003.7, SEARCH-005.5
	it('passes the loupe\'s looking and deciding keys over the results, and none that changes a file', () => {
		const { handlers, done } = keys(true, true)

		handlers!.next!()
		handlers!.zoom!()
		handlers!.decide!({ kind: 'flag', flag: 'rejected' }, true)
		handlers!.tag!()
		handlers!.undo!()
		handlers!.close!()

		expect(done).toEqual(['loupe next', 'loupe zoom', 'loupe decide', 'loupe tag', 'undo', 'loupe close'])
		expect(Object.keys(handlers!).sort()).toEqual(['close', 'decide', 'next', 'redo', 'shortcuts', 'tag', 'undo', 'zoom'])
	})
})
