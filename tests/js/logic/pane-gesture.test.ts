// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { DOUBLE_TAP_MS } from '../../../src/logic/double-tap.ts'
import { paneGesture } from '../../../src/logic/pane-gesture.ts'

describe('paneGesture', () => {
	// spec: SERIES-010.3
	it('toggles the zoom on a mouse click', () => {
		const gesture = paneGesture()
		gesture.down(1, { x: 10, y: 20 }, 'mouse')

		expect(gesture.up(1, { x: 11, y: 20 }, 0)).toEqual({ kind: 'toggle', point: { x: 11, y: 20 } })
	})

	// spec: SERIES-010.1
	it('pans once a drag passes the slop, and a drag is no click', () => {
		const gesture = paneGesture()
		gesture.down(1, { x: 0, y: 0 }, 'mouse')

		expect(gesture.move(1, { x: 3, y: 0 })).toBeNull()
		expect(gesture.move(1, { x: 10, y: 5 })).toEqual({ kind: 'pan', dx: 7, dy: 5 })
		expect(gesture.up(1, { x: 10, y: 5 }, 0)).toBeNull()
	})

	// spec: SERIES-010.3
	it('toggles the zoom on a double tap only', () => {
		const gesture = paneGesture()
		gesture.down(1, { x: 50, y: 50 }, 'touch')
		expect(gesture.up(1, { x: 50, y: 50 }, 1000)).toBeNull()
		gesture.down(2, { x: 52, y: 50 }, 'touch')

		expect(gesture.up(2, { x: 52, y: 50 }, 1000 + DOUBLE_TAP_MS - 1)).toEqual({ kind: 'toggle', point: { x: 52, y: 50 } })
	})

	// spec: SERIES-010.1
	it('pinches and pans with two fingers about their middle', () => {
		const gesture = paneGesture()
		gesture.down(1, { x: 0, y: 0 }, 'touch')
		gesture.down(2, { x: 100, y: 0 }, 'touch')

		expect(gesture.move(2, { x: 200, y: 0 })).toEqual({ kind: 'pinch', centre: { x: 100, y: 0 }, factor: 2, dx: 50, dy: 0 })
		expect(gesture.up(2, { x: 200, y: 0 }, 0)).toBeNull()
		expect(gesture.up(1, { x: 0, y: 0 }, 0)).toBeNull()
	})

	// spec: SERIES-010.1
	it('ignores a pointer it did not see go down, and a cancelled one', () => {
		const gesture = paneGesture()

		expect(gesture.move(9, { x: 1, y: 1 })).toBeNull()
		expect(gesture.up(9, { x: 1, y: 1 }, 0)).toBeNull()
		gesture.down(1, { x: 0, y: 0 }, 'mouse')
		gesture.cancel(1)
		expect(gesture.up(1, { x: 0, y: 0 }, 0)).toBeNull()
	})
})
