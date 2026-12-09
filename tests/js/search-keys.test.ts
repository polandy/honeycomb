// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HotkeyHandlers } from '../../src/shared/hotkeys-flow.ts'

import { describe, expect, it } from 'vitest'
import { searchHotkeys } from '../../src/search/search-keys.ts'

/** The keys over results the test sets up; it records what they do. */
function keys(shown: boolean, overResults: boolean, count = 3) {
	const done: string[] = []
	const record = (name: string) => () => void done.push(name)
	const loupe: HotkeyHandlers = { next: record('loupe next'), close: record('loupe close'), zoom: record('loupe zoom'), decide: () => void done.push('loupe decide'), tag: record('loupe tag'), compare: record('loupe compare') }
	const handlers = searchHotkeys({
		shown: () => shown,
		overResults: () => overResults,
		loupe: () => loupe,
		grid: () => ({ focusedIndex: () => 1, step: (move) => done.push(`step ${move}`), reveal: () => undefined, jumpSeries: () => undefined }),
		count: () => count,
		openLoupe: (index) => done.push(`open ${index}`),
		shortcuts: record('shortcuts'),
	})
	return { handlers, done }
}

describe('searchHotkeys', () => {
	it('leaves the keys to the folder while no result shows', () => {
		expect(keys(false, false).handlers).toBeNull()
	})

	// spec: SEARCH-003.6
	it('moves the focus over the results and opens the loupe on the focused one, and decides nothing', () => {
		const { handlers, done } = keys(true, false)

		handlers!.next!()
		handlers!.down!()
		handlers!.loupe!()

		expect(done).toEqual(['step next', 'step down', 'open 1'])
		expect(Object.keys(handlers!).sort()).toEqual(['down', 'first', 'last', 'loupe', 'next', 'previous', 'shortcuts', 'up'])
	})

	it('opens no loupe without a photo result', () => {
		expect(keys(true, false, 0).handlers!.loupe!()).toBe(false)
	})

	// spec: SEARCH-003.7
	it('passes the loupe\'s looking keys over the results and none that changes a file', () => {
		const { handlers, done } = keys(true, true)

		handlers!.next!()
		handlers!.zoom!()
		handlers!.close!()

		expect(done).toEqual(['loupe next', 'loupe zoom', 'loupe close'])
		expect(Object.keys(handlers!).sort()).toEqual(['close', 'next', 'shortcuts', 'zoom'])
	})
})
