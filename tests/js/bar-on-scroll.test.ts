// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useBarOnScroll } from '../../src/grid/bar-on-scroll.ts'

function setup() {
	const enabled = ref(true)
	const pinned = ref(false)
	const bar = useBarOnScroll({ barHeight: () => 80, enabled: () => enabled.value, pinned: () => pinned.value })
	return { enabled, pinned, ...bar }
}

describe('useBarOnScroll', () => {
	// spec: APP-006.1, APP-006.2
	it('hides on scrolling down and shows on scrolling up', () => {
		const { hidden, scrolled } = setup()

		scrolled(200, 2000)
		scrolled(300, 2000)
		expect(hidden.value).toBe(true)
		scrolled(270, 2000)
		expect(hidden.value).toBe(false)
	})

	// spec: APP-006.6
	it('shows the bar and keeps it while it is pinned', () => {
		const { hidden, pinned, scrolled } = setup()
		scrolled(200, 2000)
		scrolled(300, 2000)

		pinned.value = true
		expect(hidden.value).toBe(false)
		scrolled(500, 2000)
		expect(hidden.value).toBe(false)
	})

	// spec: APP-006.6
	it('counts travel from where the user is when the bar is released', () => {
		const { hidden, pinned, scrolled } = setup()
		pinned.value = true
		scrolled(500, 2000)
		pinned.value = false

		scrolled(490, 2000)
		expect(hidden.value).toBe(false)
		scrolled(530, 2000)
		expect(hidden.value).toBe(true)
	})

	// spec: APP-006.7
	it('never hides on a wide window', () => {
		const { hidden, enabled, scrolled } = setup()
		enabled.value = false

		scrolled(200, 2000)
		scrolled(900, 2000)
		expect(hidden.value).toBe(false)
	})
})
