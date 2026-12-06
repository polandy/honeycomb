// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useMediaQuery } from '../../src/shared/media-query.ts'

class FakeList {
	matches: boolean
	listeners = new Set<() => void>()
	constructor(matches: boolean) {
		this.matches = matches
	}

	addEventListener(_type: string, listener: () => void) {
		this.listeners.add(listener)
	}

	removeEventListener(_type: string, listener: () => void) {
		this.listeners.delete(listener)
	}

	set(matches: boolean) {
		this.matches = matches
		this.listeners.forEach((listener) => listener())
	}
}

function mountWith(list: FakeList) {
	vi.stubGlobal('matchMedia', () => list)
	let seen = (): boolean => false
	const wrapper = mount(defineComponent({
		setup() {
			const matches = useMediaQuery('(max-width: 520px)')
			seen = () => matches.value
			return () => h('div')
		},
	}))
	return { wrapper, seen: () => seen() }
}

afterEach(() => vi.unstubAllGlobals())

describe('useMediaQuery', () => {
	it('starts with the current match and follows changes', () => {
		const list = new FakeList(true)
		const { seen } = mountWith(list)

		expect(seen()).toBe(true)
		list.set(false)
		expect(seen()).toBe(false)
		list.set(true)
		expect(seen()).toBe(true)
	})

	it('stops listening when the component unmounts', () => {
		const list = new FakeList(false)
		const { wrapper } = mountWith(list)

		expect(list.listeners.size).toBe(1)
		wrapper.unmount()
		expect(list.listeners.size).toBe(0)
	})
})
