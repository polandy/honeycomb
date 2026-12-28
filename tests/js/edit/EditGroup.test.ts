// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Adjustment, EditSettings, GroupId, SourceFacts } from '../../../src/logic/edit/schema.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import EditGroup from '../../../src/edit/EditGroup.vue'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { createRegistry } from '../../../src/logic/edit/registry.ts'
import { neutral, PARAMS } from '../../../src/logic/edit/schema.ts'

const JPEG: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5200, tint: 8 } }

const rawColour: Adjustment = {
	id: 'rawColour',
	group: 'colour',
	domain: 'scene',
	inputs: ['raw'],
	params: PARAMS.filter((spec) => ['temperature', 'tint', 'profile'].includes(spec.id)),
	needs: [],
	glsl: 'return c;',
	reference: (rgb) => rgb,
}
const rawRegistry = createRegistry([rawColour, ...adjustments])

function mountGroup(group: GroupId, { source = JPEG, settings = {}, ...rest }: { source?: SourceFacts, settings?: Partial<EditSettings>, open?: boolean, collapsible?: boolean, disabled?: boolean } = {}) {
	const log: unknown[][] = []
	const start = neutral(source)
	const wrapper = mount(EditGroup, {
		attachTo: document.body,
		props: {
			group,
			settings: { ...start, ...settings, values: { ...start.values, ...settings.values } },
			source,
			open: true,
			collapsible: true,
			disabled: false,
			registry: rawRegistry,
			...rest,
			onChange: (...args: unknown[]) => void log.push(args),
			onGestureStart: () => void log.push(['start']),
			onGestureEnd: () => void log.push(['end']),
		},
	})
	return { wrapper, log, select: (index: number) => wrapper.findAllComponents(NcSelect)[index]! }
}

describe('EditGroup', () => {
	// spec: EDIT-004.4
	it('shows the planned settings disabled with their chip, reachable by keyboard and in words', () => {
		const { wrapper } = mountGroup('colour')
		const later = wrapper.findAll('.edit-group__later')

		expect(later.map((row) => row.get('.edit-group__name').text())).toEqual(['White balance picker', 'Colour mix', 'Colour grading'])
		for (const row of later) {
			expect(row.attributes()).toMatchObject({ role: 'button', tabindex: '0', 'aria-disabled': 'true' })
			expect(row.get('.edit-group__chip').text()).toBe('Later')
		}
		expect(later[0]!.attributes('data-tip')).toBe('White balance picker comes later')
	})

	// spec: EDIT-004.4
	it('passes a slider of the group on with its parameter', async () => {
		const { wrapper, log } = mountGroup('effects', { settings: { values: { vignette: -30 } } })

		expect(wrapper.findAll('input[type=range]').map((input) => input.attributes('aria-label'))).toEqual(['Texture', 'Clarity', 'Dehaze', 'Vignette', 'Midpoint', 'Feather'])
		await wrapper.get('[data-param=vignetteFeather] input').trigger('keydown', { key: 'ArrowRight' })

		expect(log).toEqual([['start'], ['vignetteFeather', 51], ['end']])
	})

	// spec: EDIT-004.4
	it('switches Black and white, but not while a save runs', async () => {
		const { wrapper } = mountGroup('colour')
		const toggle = wrapper.get<HTMLInputElement>('.edit-group__switch input')

		expect(toggle.attributes('role')).toBe('switch')
		toggle.element.click()
		expect(wrapper.emitted('toggleGrayscale')).toEqual([[]])

		await wrapper.setProps({ settings: { ...neutral(JPEG), grayscale: true }, disabled: true })
		toggle.element.click()
		expect(wrapper.emitted('toggleGrayscale')).toHaveLength(1)
		expect(toggle.element.checked).toBe(true)
		expect(toggle.attributes('aria-disabled')).toBe('true')
	})

	// spec: EDIT-004.7
	it('shows the dot with its word while a setting is away from neutral', async () => {
		const { wrapper } = mountGroup('light')
		const header = wrapper.get('.edit-group__header')

		expect(header.text()).toBe('Light')
		expect(header.find('.edit-dot--changed').exists()).toBe(false)

		await wrapper.setProps({ settings: { ...neutral(JPEG), values: { exposure: 0.05 } } })
		expect(header.text().replace(/\s+/g, ' ')).toBe('Light changed')
		expect(header.find('.edit-dot--changed').exists()).toBe(true)

		await wrapper.setProps({ settings: neutral(JPEG) })
		expect(header.text()).toBe('Light')
	})

	// spec: EDIT-004.3
	it('opens and closes by its header; the closed rows are inert', async () => {
		const { wrapper } = mountGroup('light')
		const header = wrapper.get('.edit-group__header')
		const panel = wrapper.get('.disclosure')

		expect(header.attributes('aria-expanded')).toBe('true')
		expect(header.attributes('aria-controls')).toBe(panel.attributes('id'))
		await header.trigger('click')
		expect(wrapper.emitted('toggle')).toEqual([[]])

		await wrapper.setProps({ open: false })
		expect(header.attributes('aria-expanded')).toBe('false')
		expect(wrapper.get('.disclosure__inner').attributes('inert')).toBeDefined()
		expect(wrapper.findAll('input[type=range]')).toHaveLength(6)
	})

	// spec: EDIT-004.3
	it('is only its rows in the sheet', () => {
		const { wrapper } = mountGroup('light', { collapsible: false })

		expect(wrapper.find('.edit-group__header').exists()).toBe(false)
		expect(wrapper.find('.disclosure').exists()).toBe(false)
		expect(wrapper.findAll('input[type=range]')).toHaveLength(6)
	})

	// spec: EDIT-004.4
	it('has the White balance and Profile lists of a RAW and its Kelvin slider', () => {
		const { wrapper, select, log } = mountGroup('colour', { source: RAW })

		expect(wrapper.get('[data-param=temperature] .edit-slider__value').text()).toBe('5200 K')
		expect(select(0).props()).toMatchObject({ options: [{ label: 'As Shot', value: 0 }] })
		expect(wrapper.findAll('.vs__selected').map((chosen) => chosen.text())).toEqual(['As Shot', 'Standard'])

		select(1).vm.$emit('update:modelValue', { label: 'Vivid', value: 2 })
		expect(log).toEqual([['start'], ['profile', 2], ['end']])
	})

	// spec: EDIT-004.4
	it('reads Custom after a move, and As Shot sets both sliders back as one gesture', () => {
		const { wrapper, select, log } = mountGroup('colour', { source: RAW, settings: { values: { temperature: 7000 } } })

		expect(wrapper.find('.vs__selected').text()).toBe('Custom')
		select(0).vm.$emit('update:modelValue', { label: 'As Shot', value: 0 })

		expect(log).toEqual([['start'], ['temperature', 5200], ['tint', 8], ['end']])
	})
})
