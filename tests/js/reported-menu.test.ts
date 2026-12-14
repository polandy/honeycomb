// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import { useReportedMenu } from '../../src/shared/reported-menu.ts'

/** Mounts a component using the composable and returns its reporter and the open count the parent would hold. */
function host() {
	const state = { open: 0, reportMenu: (_open: boolean) => {} }
	const wrapper = mount(defineComponent({
		setup() {
			state.reportMenu = useReportedMenu((open) => {
				state.open += open ? 1 : -1
			})
			return () => h('div')
		},
	}))
	return { state, wrapper }
}

describe('useReportedMenu', () => {
	// spec: SERIES-005.13
	it('counts a menu once however often it reports the same state', () => {
		const { state } = host()
		state.reportMenu(true)
		state.reportMenu(true)
		expect(state.open).toBe(1)
		state.reportMenu(false)
		state.reportMenu(false)
		expect(state.open).toBe(0)
	})

	it('reports no close for a menu that was never open', () => {
		const { state } = host()
		state.reportMenu(false)
		expect(state.open).toBe(0)
	})

	it('reports the close of a menu that unmounts open, once', () => {
		const { state, wrapper } = host()
		state.reportMenu(true)
		wrapper.unmount()
		expect(state.open).toBe(0)
	})

	it('reports no close when a closed menu unmounts', () => {
		const { state, wrapper } = host()
		state.reportMenu(true)
		state.reportMenu(false)
		wrapper.unmount()
		expect(state.open).toBe(0)
	})
})
