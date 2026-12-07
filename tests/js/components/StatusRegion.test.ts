// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import StatusRegion from '../../../src/components/StatusRegion.vue'
import { statusRegion } from '../../../src/shared/status-region.ts'

describe('StatusRegion', () => {
	// spec: APP-005.6
	it('is a polite status region in the page before anything is announced, and says the last announcement', async () => {
		statusRegion.announce('')
		const wrapper = mount(StatusRegion)
		expect(wrapper.attributes()).toMatchObject({ role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' })
		expect(wrapper.text()).toBe('')

		statusRegion.announce('Moved 8 photos to trash')
		await nextTick()

		expect(wrapper.text()).toBe('Moved 8 photos to trash')
	})

	// spec: APP-005.6
	it('puts the same text in a fresh node when it is announced again, so a screen reader reads it again', async () => {
		statusRegion.announce('Cache cleared')
		const wrapper = mount(StatusRegion)
		const first = wrapper.get('span').element

		statusRegion.announce('Cache cleared')
		await nextTick()

		expect(wrapper.get('span').element).not.toBe(first)
		expect(wrapper.text()).toBe('Cache cleared')
	})
})
