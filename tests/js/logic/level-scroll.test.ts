// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { openLevelScroll } from '../../../src/logic/level-scroll.ts'

const LEFT = { top: 2209, shown: 90 }

describe('openLevelScroll', () => {
	// spec: FOLDERS-009.32
	it('opens a deeper level at its top and keeps the left level for the way back', () => {
		const opened = openLevelScroll(new Map(), '/Photos', LEFT, '/Photos/2025')

		expect(opened.restore).toBeNull()
		expect([...opened.saved]).toEqual([['/Photos', LEFT]])
	})

	// spec: FOLDERS-009.32
	it('restores the parent that was left, once, when going back', () => {
		const down = openLevelScroll(new Map(), '/Photos', LEFT, '/Photos/2025')
		const back = openLevelScroll(down.saved, '/Photos/2025', { top: 5, shown: 30 }, '/Photos')

		expect(back.restore).toEqual(LEFT)
		expect(back.saved.size).toBe(0)
	})

	// spec: FOLDERS-009.32
	it('restores an ancestor several levels up and forgets the levels it skipped', () => {
		const one = openLevelScroll(new Map(), null, { top: 10, shown: 30 }, '/Photos')
		const two = openLevelScroll(one.saved, '/Photos', LEFT, '/Photos/2025')
		const three = openLevelScroll(two.saved, '/Photos/2025', { top: 7, shown: 30 }, '/Photos/2025/Jura')
		const up = openLevelScroll(three.saved, '/Photos/2025/Jura', { top: 1, shown: 30 }, '/Photos')

		expect(up.restore).toEqual(LEFT)
		expect([...up.saved.keys()]).toEqual([null])
	})

	// spec: FOLDERS-009.32
	it('opens a sibling reached by a jump at its top, and a sibling name sharing a prefix is no ancestor', () => {
		const down = openLevelScroll(new Map(), '/Photos/2025', LEFT, '/Photos/2025/Jura')
		const jump = openLevelScroll(down.saved, '/Photos/2025/Jura', LEFT, '/Photos/20250')

		expect(jump.restore).toBeNull()
		expect(jump.saved.size).toBe(0)
	})

	// spec: FOLDERS-009.32
	it('opens a level again from the library at its top', () => {
		const down = openLevelScroll(new Map(), null, LEFT, '/Photos')
		const home = openLevelScroll(down.saved, '/Photos', { top: 3, shown: 30 }, null)

		expect(home.restore).toEqual(LEFT)
		expect(openLevelScroll(home.saved, null, LEFT, '/Photos').restore).toBeNull()
	})
})
