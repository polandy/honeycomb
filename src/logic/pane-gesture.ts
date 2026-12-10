// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point } from './loupe-zoom.ts'

import { doubleTaps } from './double-tap.ts'

/** How far a pointer may move, in CSS pixels, and still click or tap. */
const CLICK_SLOP = 4

/** What a pointer gesture on a compare pane does. */
export type PaneAction
	= | { readonly kind: 'toggle', readonly point: Point }
		| { readonly kind: 'pan', readonly dx: number, readonly dy: number }
		| { readonly kind: 'pinch', readonly centre: Point, readonly factor: number, readonly dx: number, readonly dy: number }

/** A pointer that is down: where it went down, where it last moved, and whether it dragged. */
interface Tracked {
	readonly type: 'mouse' | 'touch'
	readonly start: Point
	last: Point
	dragged: boolean
}

/** The middle of two points and their distance. */
function spanOf(first: Point, second: Point): { readonly centre: Point, readonly distance: number } {
	return { centre: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, distance: Math.hypot(second.x - first.x, second.y - first.y) }
}

/** Turns the pointers on a compare pane into a zoom toggle (mouse click, double tap), a pan and a two-finger pinch. */
export function paneGesture() {
	const pointers = new Map<number, Tracked>()
	const taps = doubleTaps()
	// Set while two fingers were down, so lifting them is no tap.
	let multi = false

	/** The pinch of the two pointers as one of them moves. */
	function pinch(id: number, point: Point): PaneAction {
		const [first, second] = [...pointers.entries()]
		const before = spanOf(first![1].last, second![1].last)
		pointers.get(id)!.last = point
		const after = spanOf(first![1].last, second![1].last)
		return { kind: 'pinch', centre: after.centre, factor: after.distance / before.distance, dx: after.centre.x - before.centre.x, dy: after.centre.y - before.centre.y }
	}

	return {
		/** A pointer went down at a pane point. */
		down(id: number, point: Point, type: 'mouse' | 'touch'): void {
			pointers.set(id, { type, start: point, last: point, dragged: false })
			multi ||= pointers.size > 1
		},
		/** A pointer moved: a pan once past the slop, or a pinch with two down. */
		move(id: number, point: Point): PaneAction | null {
			const tracked = pointers.get(id)
			if (tracked === undefined) {
				return null
			}
			if (pointers.size === 2) {
				return pinch(id, point)
			}
			const { last } = tracked
			tracked.last = point
			tracked.dragged ||= Math.hypot(point.x - tracked.start.x, point.y - tracked.start.y) >= CLICK_SLOP
			return tracked.dragged ? { kind: 'pan', dx: point.x - last.x, dy: point.y - last.y } : null
		},
		/** A pointer went up at a time from an injected clock: a click toggles, a second quick tap too. */
		up(id: number, point: Point, time: number): PaneAction | null {
			const tracked = pointers.get(id)
			pointers.delete(id)
			const wasMulti = multi
			multi &&= pointers.size > 0
			if (tracked === undefined || tracked.dragged || wasMulti) {
				return null
			}
			const toggles = tracked.type === 'mouse' || taps.tap({ time, x: point.x, y: point.y })
			return toggles ? { kind: 'toggle', point } : null
		},
		/** The browser took a pointer over. */
		cancel(id: number): void {
			pointers.delete(id)
			multi &&= pointers.size > 0
		},
	}
}
