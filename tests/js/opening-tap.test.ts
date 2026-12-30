// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { App } from 'vue'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { DOUBLE_TAP_MS } from '../../src/logic/double-tap.ts'
import { ignoreOpeningTap, provideLastTap } from '../../src/shared/opening-tap.ts'
import { pointerEvent, tapOn } from './pointer-tap.ts'

const EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'pointercancel', 'mouseup', 'click'] as const
const OPENING = { time: 1000, x: 309, y: 810 }
const SECOND = { time: 1150, x: 312, y: 806 }

/** The events the opened screen's button got. */
let got: string[] = []
let app: App

const Screen = defineComponent({
	setup() {
		ignoreOpeningTap()
		return () => h('button', { id: 'pick', ...Object.fromEntries(EVENTS.map((type) => [`on${type[0]!.toUpperCase()}${type.slice(1)}`, () => got.push(type)])) })
	},
})

/** A page whose tile opens the screen, and closes it again on a second click. */
const Page = defineComponent({
	setup() {
		const open = ref(false)
		return () => [h('button', { id: 'tile', onClick: () => void (open.value = !open.value) }), open.value ? h(Screen) : null]
	},
})

const byId = (id: string) => document.getElementById(id)!

beforeEach(() => {
	got = []
	const root = document.createElement('div')
	document.body.replaceChildren(root)
	app = createApp(Page)
	provideLastTap(app)
	app.mount(root)
})
afterEach(() => app.unmount())

/** Opens the screen by a tap on the tile. */
async function open() {
	tapOn(byId('tile'), OPENING)
	await nextTick()
	expect(byId('pick')).not.toBeNull()
}

describe('ignoreOpeningTap', () => {
	// spec: LOUPE-002.37
	it('keeps every event of the second tap of the opening double tap from the screen, and lets the tap after it act', async () => {
		await open()

		const events = tapOn(byId('pick'), SECOND)
		expect(got).toEqual([])
		expect(events.filter((event) => event.defaultPrevented).map((event) => event.type)).toEqual(['mousedown', 'click'])

		tapOn(byId('pick'), { ...SECOND, time: SECOND.time + 50 })
		expect(got).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
	})

	// spec: LOUPE-002.37
	it.each([
		['elsewhere on the screen', { ...SECOND, x: OPENING.x - 40, y: OPENING.y }],
		['once the double-tap time is over', { ...OPENING, time: OPENING.time + DOUBLE_TAP_MS }],
	])('lets the first tap act at once %s', async (_where, tap) => {
		await open()

		tapOn(byId('pick'), tap)

		expect(got).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
	})

	// spec: LOUPE-002.37
	it('judges the first tap only: a tap elsewhere ends the opening double tap', async () => {
		await open()
		tapOn(byId('pick'), { ...SECOND, x: 20 })
		got = []

		tapOn(byId('pick'), SECOND)

		expect(got).toContain('click')
	})

	// spec: LOUPE-002.37
	it('keeps the click of a second tap whose pointer went down before the screen showed', async () => {
		await open()

		byId('pick').dispatchEvent(pointerEvent('click', SECOND))
		expect(got).toEqual([])

		byId('pick').dispatchEvent(pointerEvent('click', { ...SECOND, time: SECOND.time + 10 }))
		expect(got).toEqual(['click'])
	})

	// spec: LOUPE-002.37
	it('lets a late click without its pointer down act', async () => {
		await open()

		byId('pick').dispatchEvent(pointerEvent('click', { ...OPENING, time: OPENING.time + DOUBLE_TAP_MS }))

		expect(got).toEqual(['click'])
	})

	// spec: LOUPE-002.37
	it('ends with the second tap when that turns into a drag without a click', async () => {
		await open()
		for (const type of ['pointerdown', 'pointercancel']) {
			byId('pick').dispatchEvent(pointerEvent(type, SECOND))
		}
		expect(got).toEqual([])

		tapOn(byId('pick'), { ...SECOND, time: SECOND.time + 60 })

		expect(got).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
	})

	// spec: LOUPE-002.37
	it('keeps the second tap from the screen also when another finger touches before it lifts', async () => {
		await open()
		byId('pick').dispatchEvent(pointerEvent('pointerdown', SECOND))
		document.body.dispatchEvent(pointerEvent('pointerdown', { ...SECOND, x: 20 }, 0, false))

		byId('pick').dispatchEvent(pointerEvent('click', SECOND))

		expect(got).toEqual([])
	})

	// spec: LOUPE-002.37
	it('keeps a finger that joins the second tap from the screen until all are up, so half a pinch swipes nothing', async () => {
		await open()
		byId('pick').dispatchEvent(pointerEvent('pointerdown', SECOND))

		byId('pick').dispatchEvent(pointerEvent('pointerdown', { ...SECOND, x: 20 }, 0, false))
		byId('pick').dispatchEvent(pointerEvent('pointerup', SECOND))
		byId('pick').dispatchEvent(pointerEvent('pointerup', { ...SECOND, x: 20 }, 0, false))
		expect(got).toEqual([])

		tapOn(byId('pick'), { ...SECOND, time: SECOND.time + 60 })
		expect(got).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
	})

	// spec: LOUPE-002.37
	it('moves no focus on the second tap whose pointer went down before the screen showed', async () => {
		await open()

		const events = ['mousedown', 'mouseup', 'click'].map((type) => pointerEvent(type, SECOND))
		events.forEach((event) => byId('pick').dispatchEvent(event))

		expect(got).toEqual([])
		expect(events.filter((event) => event.defaultPrevented).map((event) => event.type)).toEqual(['mousedown', 'click'])
	})

	// spec: LOUPE-002.37
	it('lets a key press on a control act at once, also during the second tap', async () => {
		await open()
		byId('pick').click()
		expect(got).toEqual(['click'])

		byId('pick').dispatchEvent(pointerEvent('pointerdown', SECOND))
		byId('pick').click()

		expect(got).toEqual(['click', 'click'])
	})

	// spec: LOUPE-002.37
	it('ignores nothing on a screen a key opened, though a tap came just before', async () => {
		tapOn(document.body, OPENING)
		byId('tile').click()
		await nextTick()

		tapOn(byId('pick'), SECOND)

		expect(got).toContain('click')
	})

	it('listens no more once the screen closed', async () => {
		await open()
		byId('tile').click()
		await nextTick()
		const seen: string[] = []
		document.body.addEventListener('click', () => seen.push('click'), { once: true })

		tapOn(document.body, SECOND)

		expect(seen).toEqual(['click'])
	})

	it('acts without an app that keeps the last tap', () => {
		const bare = createApp(Screen)
		const box = document.body.appendChild(document.createElement('div'))
		bare.mount(box)

		tapOn(box.querySelector('button')!, SECOND)

		expect(got).toContain('click')
		bare.unmount()
	})
})
