// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { App } from 'vue'

import { config } from '@vue/test-utils'
import { provideLastTap } from '../../src/shared/opening-tap.ts'

/** Where and when a tap goes down, in CSS pixels and ms. */
export interface TapAt { time: number, x: number, y: number }

/** The event at the time and place, as a pointer makes it: its click counts from 1; `primary` is false for a further finger. */
export function pointerEvent(type: string, { time, x, y }: TapAt, detail = type === 'click' ? 1 : 0, primary = true): MouseEvent {
	const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, detail }
	const event = type.startsWith('mouse') ? new MouseEvent(type, init) : new PointerEvent(type, { ...init, isPrimary: primary, pointerId: primary ? 1 : 2 })
	Object.defineProperty(event, 'timeStamp', { value: time })
	return event
}

/** The events of one tap or mouse click, in the order a browser sends them; returns them for a look at what became of each. */
export function tapOn(target: Element, at: TapAt): MouseEvent[] {
	return ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].map((type) => {
		const event = pointerEvent(type, at)
		target.dispatchEvent(event)
		return event
	})
}

/** The tap that opens a screen under test, and the second one of a quick double tap at the same place. */
const OPENING: TapAt = { time: 1000, x: 309, y: 810 }
const SECOND: TapAt = { ...OPENING, time: 1150 }

/** Has the next mounted screen opened by a tap, in an app that keeps the last tap. */
export function openByTap(): void {
	config.global.plugins = [{
		install(app: App) {
			provideLastTap(app)
			tapOn(document.body, OPENING)
		},
	}]
}

/** The second tap of the double tap that opened the screen, on one of its controls. */
export const secondTapOn = (control: Element) => tapOn(control, SECOND)

/** Mounts screens again as no tap had opened them. */
export function resetOpenByTap(): void {
	config.global.plugins = []
}
