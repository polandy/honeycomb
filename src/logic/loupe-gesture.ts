// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { PinchCentre } from './loupe-zoom.ts'

import { doubleTaps } from './double-tap.ts'

/** Each outer tap zone's share of the stage width (`docs/dev/plan.md` Tap zones). */
const TAP_ZONE = 0.3

/** The longest touch that is a tap, the tooltip's long-press time. */
export const TAP_MAX_MS = 500

/** The movement in CSS pixels below which a touch is still a tap. */
const TAP_SLOP = 8

/** The longest two-finger tap, from the first finger's down to the last one's up. */
const TWO_FINGER_TAP_MS = 350

/** The farthest either finger of a two-finger tap may move, in CSS pixels. */
const TWO_FINGER_TAP_SLOP = 12

/** The share of the stage width a drag must travel to page, and of its height to swipe. */
const PAGE_DISTANCE = 0.22

/** The speed in CSS pixels per millisecond at which a flick pages or swipes however short it is. */
const PAGE_SPEED = 0.5

/** How many recent pointer positions measure a flick's speed. */
const SPEED_SAMPLES = 6

/** A pointer event as the gestures take it: position relative to the stage, time in ms. */
export interface GesturePointer {
	readonly id: number
	readonly x: number
	readonly y: number
	readonly time: number
	readonly type: 'mouse' | 'pen' | 'touch'
}

/** What the gestures need to know about the stage when a pointer goes down. */
export interface GestureContext {
	readonly width: number
	readonly height: number
	readonly zoomed: boolean
}

/** A vertical swipe's direction. */
export type SwipeDirection = 'up' | 'down'

/** The flag each swipe direction sets, or null where it does nothing. */
export type SwipeSetting = Readonly<Record<SwipeDirection, Flag | null>>

/** Swipe up picks, swipe down rejects (`docs/dev/plan.md` Q6). */
export const DEFAULT_SWIPES: SwipeSetting = { up: 'picked', down: 'rejected' }

/** No swipe decides, as in the Browse view (BROWSE-002.11). */
export const NO_SWIPES: SwipeSetting = { up: null, down: null }

/** What a gesture asks the loupe to do. */
export type GestureAction
	= | { readonly kind: 'page', readonly step: -1 | 1 }
		| { readonly kind: 'overlays' }
		| { readonly kind: 'chrome-free' }
		| { readonly kind: 'drag', readonly dx: number }
		| { readonly kind: 'settle' }
		| { readonly kind: 'lift', readonly dy: number, readonly swipe: SwipeDirection | null }
		| { readonly kind: 'swipe', readonly direction: SwipeDirection }
		| { readonly kind: 'pan-start' }
		| { readonly kind: 'pan', readonly dx: number, readonly dy: number }
		| { readonly kind: 'pinch-start', readonly centre: PinchCentre }
		| { readonly kind: 'pinch', readonly centre: PinchCentre }
		| { readonly kind: 'pinch-end' }
		| { readonly kind: 'two-finger-tap' }

/** The zone a tap at `fraction` of the stage width falls in: previous, middle or next. */
export function tapZone(fraction: number, zoomed: boolean, type: GesturePointer['type']): -1 | 0 | 1 {
	if (zoomed || type === 'mouse') {
		return 0
	}
	return fraction < TAP_ZONE ? -1 : fraction > 1 - TAP_ZONE ? 1 : 0
}

type Mode = 'undecided' | 'drag' | 'vertical' | 'pan' | 'pinch' | 'done'

/** The flag a swipe in `direction` sets under `setting`. */
export function swipeFlag(direction: SwipeDirection, setting: SwipeSetting = DEFAULT_SWIPES): Flag | null {
	return setting[direction]
}

/** What a lifted photo shows: the flag its release sets, whether the release decides, and how near it is (0 to 1). */
export interface SwipeHint {
	readonly flag: Flag
	readonly armed: boolean
	readonly progress: number
}

/** The hint for a photo lifted by `dy` on a stage `height` tall whose release swipes `swipe`, or settles back on null. */
export function swipeHint(dy: number, swipe: SwipeDirection | null, height: number, setting: SwipeSetting = DEFAULT_SWIPES): SwipeHint | null {
	const flag = setting[swipe ?? (dy < 0 ? 'up' : 'down')]
	if (flag === null || (swipe === null && dy === 0)) {
		return null
	}
	return { flag, armed: swipe !== null, progress: swipe !== null ? 1 : Math.min(1, Math.abs(dy) / (height * PAGE_DISTANCE)) }
}

/** Recognises taps, two-finger taps, swipes, pans and pinches on the loupe's stage from its pointer events. */
export function loupeGestures(context: () => GestureContext) {
	const pointers = new Map<number, GesturePointer>()
	let mode: Mode = 'undecided'
	let start: GesturePointer | null = null
	let zoomed = false
	let samples: GesturePointer[] = []
	const taps = doubleTaps()
	// Every finger of the gesture by where it went down, the ignored third one too.
	const origins = new Map<number, GesturePointer>()
	let since = 0
	let moved = false
	/** A pinch whose end waits for the last finger, as it may still be a two-finger tap. */
	let pending = false

	/** Notes a finger that left the reach of a tap. */
	function track(pointer: GesturePointer) {
		const from = origins.get(pointer.id)!
		moved ||= Math.hypot(pointer.x - from.x, pointer.y - from.y) > TWO_FINGER_TAP_SLOP
	}

	/** Whether the gesture up to `time` can be a two-finger tap. */
	function tappable(time: number): boolean {
		return origins.size === 2 && !moved && time - since <= TWO_FINGER_TAP_MS
	}

	/** The centre and distance of the first two fingers. */
	function centre(): PinchCentre {
		const [a, b] = [...pointers.values()] as [GesturePointer, GesturePointer]
		return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
	}

	/** The action of a tap that ended at `end`. */
	function tapAction(end: GesturePointer): GestureAction | null {
		const { width } = context()
		const zone = tapZone(end.x / width, zoomed, end.type)
		if (zone !== 0) {
			taps.reset()
			return { kind: 'page', step: zone }
		}
		return { kind: taps.tap(end) ? 'chrome-free' : 'overlays' }
	}

	/** The signed travel along `axis` of a drag that went far or fast enough, else null. */
	function flung(end: GesturePointer, axis: 'x' | 'y'): number | null {
		const first = samples[0]!
		const last = samples.at(-1)!
		const speed = (last[axis] - first[axis]) / Math.max(1, last.time - first.time)
		const travel = end[axis] - start![axis]
		const far = Math.abs(travel) > (axis === 'x' ? context().width : context().height) * PAGE_DISTANCE
		return far ? travel : Math.abs(speed) > PAGE_SPEED ? speed : null
	}

	/** The swipe a vertical drag released at `end` makes, null when it settles back. */
	function released(end: GesturePointer): SwipeDirection | null {
		const travel = flung(end, 'y')
		return travel === null ? null : travel < 0 ? 'up' : 'down'
	}

	/** Pages after a sideways drag, or swipes after a vertical one, that went far or fast enough, else settles back. */
	function dragEnd(end: GesturePointer, ended: 'drag' | 'vertical'): GestureAction {
		if (ended === 'vertical') {
			const direction = released(end)
			return direction === null ? { kind: 'settle' } : { kind: 'swipe', direction }
		}
		const travel = flung(end, 'x')
		return travel === null ? { kind: 'settle' } : { kind: 'page', step: travel < 0 ? 1 : -1 }
	}

	return {
		down(pointer: GesturePointer): GestureAction | null {
			if (pointers.size === 0) {
				origins.clear()
				since = pointer.time
				moved = false
			}
			origins.set(pointer.id, pointer)
			if (pointers.size >= 2) {
				return null
			}
			pointers.set(pointer.id, pointer)
			if (pointers.size === 2) {
				mode = 'pinch'
				pending = false
				return { kind: 'pinch-start', centre: centre() }
			}
			mode = 'undecided'
			start = pointer
			samples = [pointer]
			zoomed = context().zoomed
			return zoomed ? { kind: 'pan-start' } : null
		},
		move(pointer: GesturePointer): GestureAction | null {
			if (!pointers.has(pointer.id)) {
				return null
			}
			pointers.set(pointer.id, pointer)
			track(pointer)
			if (mode === 'pinch') {
				return { kind: 'pinch', centre: centre() }
			}
			const dx = pointer.x - start!.x
			const dy = pointer.y - start!.y
			if (mode === 'undecided') {
				if (Math.hypot(dx, dy) < TAP_SLOP) {
					return null
				}
				mode = zoomed ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'drag' : 'vertical'
			}
			samples = [...samples, pointer].slice(-SPEED_SAMPLES)
			if (mode === 'pan') {
				return { kind: 'pan', dx, dy }
			}
			return mode === 'drag' ? { kind: 'drag', dx } : mode === 'vertical' ? { kind: 'lift', dy, swipe: released(pointer) } : null
		},
		up(pointer: GesturePointer): GestureAction | null {
			if (!pointers.delete(pointer.id)) {
				return null
			}
			track(pointer)
			const pinched = mode === 'pinch'
			if (pinched) {
				mode = 'done'
				pending = true
			}
			if (pending && (pointers.size === 0 || !tappable(pointer.time))) {
				pending = false
				if (!tappable(pointer.time)) {
					return { kind: 'pinch-end' }
				}
				taps.reset()
				return { kind: 'two-finger-tap' }
			}
			if (pinched || pointers.size > 0) {
				return null
			}
			const ended = mode
			mode = 'undecided'
			if (ended === 'drag' || ended === 'vertical') {
				return dragEnd(pointer, ended)
			}
			return ended === 'undecided' && pointer.time - start!.time <= TAP_MAX_MS ? tapAction(pointer) : null
		},
		cancel(pointer: GesturePointer): GestureAction | null {
			if (!pointers.delete(pointer.id)) {
				return null
			}
			const ended = mode
			mode = pointers.size > 0 ? 'done' : 'undecided'
			moved = true
			if (ended === 'pinch' || pending) {
				pending = false
				return { kind: 'pinch-end' }
			}
			return ended === 'drag' || ended === 'vertical' ? { kind: 'settle' } : null
		},
	}
}
