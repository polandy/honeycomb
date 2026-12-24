// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import EditSelectRow from '../../../src/edit/EditSelectRow.vue'

const NAMES = ['Standard', 'Neutral', 'Vivid']

function mountRow(value: number, disabled = false) {
	const wrapper = mount(EditSelectRow, { props: { label: 'Profile', names: NAMES, value, disabled } })
	return { wrapper, select: wrapper.getComponent(NcSelect) }
}

describe('EditSelectRow', () => {
	// spec: EDIT-004.4
	it('names the list and shows the current choice among all of them', () => {
		const { wrapper, select } = mountRow(1)

		expect(wrapper.attributes('aria-label')).toBe('Profile')
		expect(wrapper.attributes('data-tip')).toBe('Profile')
		expect(wrapper.get('.vs__selected').text()).toBe('Neutral')
		expect(select.props()).toMatchObject({ options: NAMES.map((label, value) => ({ label, value })) })
	})

	it('emits a new choice once and the current one not at all', () => {
		const { wrapper, select } = mountRow(1)

		select.vm.$emit('update:modelValue', { label: 'Neutral', value: 1 })
		select.vm.$emit('update:modelValue', { label: 'Vivid', value: 2 })

		expect(wrapper.emitted('change')).toEqual([[2]])
	})

	it('keeps the choice readable, but fixed, while a save runs', () => {
		const { wrapper, select } = mountRow(2, true)

		select.vm.$emit('update:modelValue', { label: 'Standard', value: 0 })

		expect(wrapper.emitted('change')).toBeUndefined()
		expect(wrapper.attributes('aria-disabled')).toBe('true')
		expect(wrapper.attributes('data-tip')).toBe('Saving…')
		expect(select.props()).toMatchObject({ disabled: true })
		expect(wrapper.get('.vs__selected').text()).toBe('Vivid')
	})
})
