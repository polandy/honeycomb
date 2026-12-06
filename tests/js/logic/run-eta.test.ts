import { describe, expect, it } from 'vitest'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { nextTick, ref } from 'vue'
import { etaText, useRunEta } from '../../../src/hashes/pass-eta.ts'
import { etaSeconds } from '../../../src/logic/run-eta.ts'

describe('etaSeconds', () => {
	// spec: SERIES-004.23
	it('divides the run time by the photos done and multiplies by the photos left', () => {
		expect(etaSeconds({ done: 4, total: 10, activeSeconds: 40, final: true })).toBe(60)
		expect(etaSeconds({ done: 3, total: 10, activeSeconds: 10, final: true })).toBe(24)
	})

	// spec: SERIES-004.23
	it('has none before the first photo, with none left or while the total is a lower bound', () => {
		expect(etaSeconds({ done: 0, total: 10, activeSeconds: 40, final: true })).toBeNull()
		expect(etaSeconds({ done: 10, total: 10, activeSeconds: 40, final: true })).toBeNull()
		expect(etaSeconds({ done: 4, total: 10, activeSeconds: 40, final: false })).toBeNull()
	})
})

describe('etaText', () => {
	// spec: SERIES-004.23
	it('names under a minute, minutes and hours with minutes', () => {
		expect(etaText(59)).toBe('Less than a minute left')
		expect(etaText(60)).toBe('About 1 min left')
		expect(etaText(150)).toBe('About 3 min left')
		expect(etaText(3600)).toBe('About 1 h 0 min left')
		expect(etaText(3 * 3600 + 25 * 60)).toBe('About 3 h 25 min left')
	})
})

describe('useRunEta', () => {
	// spec: SERIES-004.23
	it('counts the time the pass is active, not the paused time', async () => {
		let time = 0
		const done = ref(0)
		const active = ref(true)
		const eta = useRunEta({ now: () => time * 1000, done, total: ref(10), final: ref(true), active })
		await nextTick()
		time = 10
		done.value = 1
		await nextTick()
		expect(eta.value).toBe(90)

		active.value = false
		await nextTick()
		time = 1000
		active.value = true
		await nextTick()
		time = 1010
		done.value = 2
		await nextTick()
		expect(eta.value).toBe(80)
	})

	// spec: SERIES-004.23
	it('starts afresh when the photos done fall back', async () => {
		let time = 0
		const done = ref(0)
		const eta = useRunEta({ now: () => time * 1000, done, total: ref(10), final: ref(true), active: ref(true) })
		await nextTick()
		time = 100
		done.value = 5
		await nextTick()
		done.value = 0
		await nextTick()
		time = 110
		done.value = 1
		await nextTick()

		expect(eta.value).toBe(90)
	})
})
