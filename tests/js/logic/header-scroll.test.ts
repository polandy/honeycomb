// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { headerHiddenAfter } from '../../../src/logic/header-scroll.ts'

const LONG = { scrollHeight: 3000, clientHeight: 800, headerHeight: 150 }

describe('headerHiddenAfter', () => {
	// spec: FOLDERS-009.31
	it('hides on a scroll down once the header has left the top', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: false, previousTop: 100, top: 200 })).toBe(true)
	})

	// spec: FOLDERS-009.31
	it('keeps the header while the scroll is still within its own height', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: false, previousTop: 20, top: 150 })).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('shows again on any scroll up, however small', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: true, previousTop: 900, top: 899 })).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('shows at the top of the list, also on an overscroll above it', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: true, previousTop: 0, top: 0 })).toBe(false)
		expect(headerHiddenAfter({ ...LONG, hidden: true, previousTop: 5, top: -12 })).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('never hides a list that is not longer than the screen plus the header', () => {
		expect(headerHiddenAfter({ scrollHeight: 900, clientHeight: 800, headerHeight: 150, hidden: false, previousTop: 10, top: 100 })).toBe(false)
		expect(headerHiddenAfter({ scrollHeight: 950, clientHeight: 800, headerHeight: 150, hidden: false, previousTop: 10, top: 100 })).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('keeps its state when the scroll position does not change', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: true, previousTop: 500, top: 500 })).toBe(true)
		expect(headerHiddenAfter({ ...LONG, hidden: false, previousTop: 500, top: 500 })).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('stays hidden while the scroll goes on down', () => {
		expect(headerHiddenAfter({ ...LONG, hidden: true, previousTop: 500, top: 520 })).toBe(true)
	})

	// spec: FOLDERS-009.31
	it('shows a header that a shrinking list leaves without room to hide', () => {
		expect(headerHiddenAfter({ scrollHeight: 800, clientHeight: 800, headerHeight: 150, hidden: true, previousTop: 500, top: 500 })).toBe(false)
	})
})
