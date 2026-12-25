// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { clearStripRoom, setStripRoom, STRIP_ROOM_PROPERTY } from '../../src/shared/strip-room.ts'

describe('strip room', () => {
	// spec: BROWSE-003.28
	it('holds room for the tallest strip and gives it back when the last one goes', () => {
		const style = document.documentElement.style
		const [first, second] = [Symbol('first'), Symbol('second')]

		setStripRoom(first, 70)
		expect(style.getPropertyValue(STRIP_ROOM_PROPERTY)).toBe('78px')
		setStripRoom(second, 90)
		expect(style.getPropertyValue(STRIP_ROOM_PROPERTY)).toBe('98px')
		clearStripRoom(second)
		expect(style.getPropertyValue(STRIP_ROOM_PROPERTY)).toBe('78px')
		clearStripRoom(first)
		expect(style.getPropertyValue(STRIP_ROOM_PROPERTY)).toBe('')
	})

	// spec: BROWSE-003.28
	it('holds none for a strip without a height', () => {
		const strip = Symbol('strip')

		setStripRoom(strip, 0)

		expect(document.documentElement.style.getPropertyValue(STRIP_ROOM_PROPERTY)).toBe('')
		clearStripRoom(strip)
	})
})
