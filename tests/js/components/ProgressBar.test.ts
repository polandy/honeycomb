// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ProgressBar from '../../../src/components/ProgressBar.vue'

const mountBar = (props: Record<string, unknown>) => mount(ProgressBar, { props: { label: 'Moving to trash', ...props } })

describe('ProgressBar', () => {
	// spec: APP-005.3
	it('is a small determinate bar by default, its fill the share done', () => {
		const wrapper = mountBar({ value: 85, max: 340 })

		expect(wrapper.attributes()).toMatchObject({ role: 'progressbar', 'aria-label': 'Moving to trash', 'aria-valuemin': '0', 'aria-valuenow': '85', 'aria-valuemax': '340' })
		expect(wrapper.attributes('aria-valuetext')).toBeUndefined()
		expect(wrapper.classes()).toEqual(['progress-bar'])
		expect(wrapper.get('.progress-bar__done').attributes('style')).toContain('width: 25%')
	})

	// spec: APP-005.3
	it('fills nothing for a total of 0', () => {
		expect(mountBar({ value: 0, max: 0 }).get('.progress-bar__done').attributes('style')).toContain('width: 0%')
	})

	// spec: APP-005.3
	it('says the counts in words and takes the full width on request', () => {
		const wrapper = mountBar({ value: 12, max: 340, valueText: '12 of 340 photos', size: 'full' })

		expect(wrapper.attributes('aria-valuetext')).toBe('12 of 340 photos')
		expect(wrapper.classes()).toContain('progress-bar--full')
	})

	// spec: APP-005.3
	it('has no value while indeterminate, only its words', () => {
		const wrapper = mountBar({ indeterminate: true, valueText: 'Scanning… 120 found so far' })

		expect(wrapper.attributes('aria-valuenow')).toBeUndefined()
		expect(wrapper.attributes('aria-valuemax')).toBeUndefined()
		expect(wrapper.attributes('aria-valuetext')).toBe('Scanning… 120 found so far')
		expect(wrapper.classes()).toContain('progress-bar--indeterminate')
		expect(wrapper.find('.progress-bar__done').attributes('style')).toBeUndefined()
	})
})
