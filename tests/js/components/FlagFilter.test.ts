// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Flag } from '../../../src/logic/decision.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppIcon from '../../../src/components/AppIcon.vue'
import FlagFilter from '../../../src/components/FlagFilter.vue'
import { FLAG_ICONS } from '../../../src/cull/flag-icons.ts'

const mountFilter = (flags: Flag[]) => mount(FlagFilter, { props: { flags: new Set(flags) } })
const chip = (wrapper: ReturnType<typeof mountFilter>, name: string) => wrapper.find(`button[aria-label="${name}"]`)

describe('FlagFilter', () => {
	// spec: IMMICH-002.13
	it('carries the server\'s count on each chip when given, and none while counting', async () => {
		const wrapper = mount(FlagFilter, { props: { flags: new Set<Flag>(), counts: { picked: 200, unflagged: 3412, rejected: 48 } } })
		expect(wrapper.findAll('.flag-filter__count').map((count) => count.text())).toEqual(['200', '3,412', '48'])

		await wrapper.setProps({ counts: null })
		expect(wrapper.find('.flag-filter__count').exists()).toBe(false)
	})

	// spec: GRID-002.13
	it('marks only the compact filter, whose count and name the width swaps', async () => {
		const wrapper = mountFilter([])
		expect(wrapper.find('.flag-filter').classes()).not.toContain('flag-filter--compact')

		await wrapper.setProps({ compact: true, counts: { picked: 1, unflagged: 2, rejected: 3 } })
		expect(wrapper.find('.flag-filter').classes()).toContain('flag-filter--compact')
		expect(wrapper.findAll('.flag-filter__count').map((count) => count.text())).toEqual(['1', '2', '3'])
		expect(wrapper.findAll('.flag-filter__label').map((label) => label.text())).toEqual(['Picked', 'Unflagged', 'Rejected'])
	})

	// spec: GRID-002.13
	it('names each chip with its count, so the accessible name holds the visible text', () => {
		const wrapper = mount(FlagFilter, { props: { flags: new Set<Flag>(), counts: { picked: 4, unflagged: 1200, rejected: 0 } } })

		expect(wrapper.findAll('button').map((button) => button.attributes('aria-label'))).toEqual(['Picked 4', 'Unflagged 1,200', 'Rejected 0'])
	})

	// spec: GRID-002.2, GRID-001.17
	it('shows a labelled filter with a chip per flag, pressed as the flags are, without a filter icon', () => {
		const wrapper = mountFilter(['picked', 'unflagged'])

		expect(wrapper.find('[role="group"]').attributes('aria-label')).toBe('Flag')
		expect(wrapper.findAll('button').map((button) => button.attributes('aria-label'))).toEqual(['Picked', 'Unflagged', 'Rejected'])
		expect(wrapper.findAll('button').map((button) => button.attributes('aria-pressed'))).toEqual(['true', 'true', 'false'])
		expect(wrapper.findAllComponents(AppIcon).map((icon) => icon.props('name'))).toEqual([FLAG_ICONS.picked, FLAG_ICONS.unflagged, FLAG_ICONS.rejected])
	})

	// spec: GRID-002.2
	it.each([
		[['picked', 'unflagged'], 'Rejected', ['picked', 'unflagged', 'rejected']],
		[['picked', 'unflagged'], 'Unflagged', ['picked']],
		[['picked'], 'Picked', []],
		[[], 'Rejected', ['rejected']],
	] as const)('with %j pressed, a tap on %s emits %j', async (flags, name, expected) => {
		const wrapper = mountFilter([...flags])

		await chip(wrapper, name).trigger('click')

		expect(wrapper.emitted('update:flags')).toEqual([[new Set(expected)]])
	})

	// spec: GRID-002.12
	it('gives the three flags three different icons', () => {
		expect(new Set(Object.values(FLAG_ICONS)).size).toBe(3)
	})
})
