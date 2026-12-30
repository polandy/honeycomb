// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { App, InjectionKey } from 'vue'
import type { Tap } from '../logic/double-tap.ts'

import { inject, onScopeDispose } from 'vue'
import { completesDoubleTap } from '../logic/double-tap.ts'

const LAST_TAP: InjectionKey<() => Tap | null> = Symbol('honeycomb last tap')
const POINTER_DOWN = 'pointerdown'
const MOUSE_DOWN = 'mousedown'
const CLICK = 'click'
/** The events a screen may get first of a tap. */
const STARTS_OF_TAP = [POINTER_DOWN, MOUSE_DOWN, CLICK] as const
/** The events that follow the pointer down of one tap, up to its click. */
const REST_OF_TAP = ['pointerup', 'pointercancel', MOUSE_DOWN, 'mouseup'] as const

/** The event as a tap, timed by the browser's own input clock. */
const tapOf = (event: MouseEvent): Tap => ({ time: event.timeStamp, x: event.clientX, y: event.clientY })

/** Whether a key or a script made the click, not a pointer. */
const withoutPointer = (event: MouseEvent) => event.detail === 0

/** Keeps the page's last tap for the screens it opens. */
export function provideLastTap(app: App): void {
	let last: Tap | null = null
	window.addEventListener(CLICK, (event) => {
		last = withoutPointer(event) ? null : tapOf(event)
	}, true)
	app.provide(LAST_TAP, () => last)
}

/** Keeps the second tap of the double tap that opened the calling screen from acting on it; any other tap acts at once (LOUPE-002.37). */
export function ignoreOpeningTap(): void {
	const opening = inject(LAST_TAP, null)?.() ?? null
	if (opening === null) {
		return
	}
	const listening = new AbortController()
	const { signal } = listening
	const stop = () => listening.abort()

	/** Keeps an event from every control, and a press from moving the focus. */
	function swallow(event: Event) {
		event.stopImmediatePropagation()
		if (event.type === MOUSE_DOWN || event.type === CLICK) {
			event.preventDefault()
		}
	}

	const rest = new AbortController()
	/** Swallows the tap up to its click, with every finger that joins it: half a pinch would swipe. The next first finger down is a new tap. */
	function swallowRest() {
		const options = { capture: true, signal: rest.signal }
		REST_OF_TAP.forEach((type) => window.addEventListener(type, swallow, options))
		window.addEventListener(CLICK, (event) => {
			if (!withoutPointer(event)) {
				swallow(event)
				rest.abort()
			}
		}, options)
		window.addEventListener(POINTER_DOWN, (event) => event.isPrimary ? rest.abort() : swallow(event), options)
	}

	// A slow page takes the second tap's pointer down before the screen shows, which then gets only the end of it.
	STARTS_OF_TAP.forEach((type) => window.addEventListener(type, (event) => {
		if (type === CLICK && withoutPointer(event)) {
			return
		}
		stop()
		if (completesDoubleTap(opening, tapOf(event))) {
			swallow(event)
			if (type !== CLICK) {
				swallowRest()
			}
		}
	}, { capture: true, signal }))

	onScopeDispose(() => {
		stop()
		rest.abort()
	})
}
