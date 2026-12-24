// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSettings, SourceFacts } from '../../../src/logic/edit/schema.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EditPanel from '../../../src/edit/EditPanel.vue'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { createRegistry } from '../../../src/logic/edit/registry.ts'
import { neutral, PARAMS } from '../../../src/logic/edit/schema.ts'

const JPEG: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5200, tint: 8 } }
const CHANGED: EditSettings = { ...neutral(JPEG), values: { exposure: 0.65, sharpening: 20 } }

/** A panel whose open group follows its own model. */
function mountPanel(layout: 'panel' | 'sheet', props: Partial<InstanceType<typeof EditPanel>['$props']> = {}, slots = {}) {
	const wrapper = mount(EditPanel, {
		attachTo: document.body,
		props: {
			settings: neutral(JPEG),
			source: JPEG,
			layout,
			group: 'light',
			'onUpdate:group': (group: InstanceType<typeof EditPanel>['$props']['group']) => void wrapper.setProps({ group }),
			...props,
		},
		slots,
	})
	const labels = () => wrapper.findAll('input[type=range]').filter((input) => input.element.closest('[inert]') === null).map((input) => input.attributes('aria-label'))
	const selected = () => wrapper.findAll('[role=tab]').filter((tab) => tab.attributes('aria-selected') === 'true').map((tab) => tab.text())
	return { wrapper, labels, selected }
}

describe('EditPanel as a side panel', () => {
	// spec: EDIT-004.3
	it('is an accordion with Light open; more than one group may be open', async () => {
		const { wrapper, labels } = mountPanel('panel')
		const headers = wrapper.findAll('.edit-group__header')

		expect(headers.map((header) => header.text())).toEqual(['Light', 'Colour', 'Effects', 'Detail'])
		expect(labels()).toEqual(['Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks'])
		expect(wrapper.find('[role=tablist]').exists()).toBe(false)

		await headers[3]!.trigger('click')
		expect(wrapper.emitted('update:group')).toEqual([['detail']])
		expect(labels()).toEqual(['Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks', 'Sharpening'])

		await headers[0]!.trigger('click')
		expect(labels()).toEqual(['Sharpening'])
		await headers[3]!.trigger('click')
		expect(labels()).toEqual([])
	})

	// spec: EDIT-004.7
	it('marks the changed groups only', () => {
		const { wrapper } = mountPanel('panel', { settings: CHANGED })

		expect(wrapper.findAll('.edit-group__header').map((header) => header.text().replace(/\s+/g, ' '))).toEqual(['Light changed', 'Colour', 'Effects', 'Detail changed'])
	})

	it('opens the group the owner of the model asks for, also after the sheet', async () => {
		const { wrapper, labels } = mountPanel('sheet', { group: 'detail' })

		await wrapper.setProps({ layout: 'panel' })
		expect(labels()).toEqual(['Sharpening'])
		await wrapper.setProps({ group: 'effects' })
		expect(labels()).toEqual(['Texture', 'Clarity', 'Dehaze', 'Vignette', 'Sharpening'])
	})
})

describe('EditPanel as a sheet', () => {
	// spec: EDIT-004.3
	it('shows one group and names it by the selected tab', async () => {
		const { wrapper, labels, selected } = mountPanel('sheet')
		const tabs = wrapper.findAll('[role=tablist] [role=tab]')

		expect(tabs.map((tab) => tab.text())).toEqual(['Light', 'Colour', 'Effects', 'Detail'])
		expect(selected()).toEqual(['Light'])

		await tabs[2]!.trigger('click')
		expect(selected()).toEqual(['Effects'])
		expect(labels()).toEqual(['Texture', 'Clarity', 'Dehaze', 'Vignette'])
		expect(wrapper.get('[role=tabpanel]').attributes('aria-labelledby')).toBe(tabs[2]!.attributes('id'))
		expect(tabs[2]!.attributes('aria-controls')).toBe(wrapper.get('[role=tabpanel]').attributes('id'))
	})

	// spec: EDIT-004.3
	it('is one Tab stop whose arrow keys, Home and End select a tab', async () => {
		const { wrapper, selected } = mountPanel('sheet', { group: 'colour' })
		const stops = () => wrapper.findAll('[role=tab]').map((tab) => tab.attributes('tabindex'))

		expect(stops()).toEqual(['-1', '0', '-1', '-1'])
		wrapper.findAll<HTMLElement>('[role=tab]')[1]!.element.focus()
		for (const [key, name] of [['ArrowRight', 'Effects'], ['End', 'Detail'], ['Home', 'Light']] as const) {
			await wrapper.get('[role=tab][aria-selected=true]').trigger('keydown', { key })
			expect(selected()).toEqual([name])
			expect(document.activeElement?.textContent.trim()).toBe(name)
		}
		expect(stops()).toEqual(['0', '-1', '-1', '-1'])
		expect(wrapper.emitted('update:group')).toEqual([['effects'], ['detail'], ['light']])
	})

	// spec: EDIT-004.3
	it('falls back to Light as a whole when Crop is asked for without crop tools', async () => {
		const { wrapper, labels, selected } = mountPanel('sheet', { group: 'crop' })
		const tabs = wrapper.findAll('[role=tab]')

		expect(labels()).toEqual(['Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks'])
		expect(selected()).toEqual(['Light'])
		expect(tabs.map((tab) => tab.attributes('tabindex'))).toEqual(['0', '-1', '-1', '-1'])
		expect(wrapper.get('[role=tabpanel]').attributes('aria-labelledby')).toBe(tabs[0]!.attributes('id'))

		await tabs[1]!.trigger('click')
		expect(selected()).toEqual(['Colour'])
	})

	// spec: EDIT-004.7
	it('marks the changed tabs only', () => {
		const { wrapper } = mountPanel('sheet', { settings: CHANGED })

		expect(wrapper.findAll('[role=tab]').map((tab) => tab.text().replace(/\s+/g, ' '))).toEqual(['Light changed', 'Colour', 'Effects', 'Detail changed'])
	})

	// spec: EDIT-004.3
	it('has the Crop tab only once there are crop tools', async () => {
		const settings = { ...neutral(JPEG), crop: { cx: 0, cy: 0, w: 10, h: 10, angle: 0 } }
		const { wrapper, labels, selected } = mountPanel('sheet', { settings }, { crop: '<p class="tools">Tools</p>' })

		expect(wrapper.findAll('[role=tab]').map((tab) => tab.text().replace(/\s+/g, ' '))).toEqual(['Light', 'Colour', 'Effects', 'Detail', 'Crop changed'])
		expect(wrapper.find('.tools').exists()).toBe(false)
		await wrapper.findAll('[role=tab]')[4]!.trigger('click')
		expect(selected()).toEqual(['Crop changed'])
		expect(wrapper.find('.tools').exists()).toBe(true)
		expect(labels()).toEqual([])
	})
})

describe.each(['panel', 'sheet'] as const)('EditPanel in the layout %s', (layout) => {
	it('runs Auto by a button that is no tab', async () => {
		const { wrapper } = mountPanel(layout)
		const auto = wrapper.get('.edit-panel__auto')

		expect(auto.text()).toBe('Auto')
		expect(auto.attributes('role')).toBeUndefined()
		expect(auto.element.closest('[role=tablist]')).toBeNull()
		expect(auto.attributes('data-tip')).toBe('Set the Light and Colour sliders automatically')
		expect(auto.attributes('data-tip-key')).toBe('A')
		await auto.trigger('click')

		expect(wrapper.emitted('auto')).toEqual([[]])
		expect(wrapper.emitted('update:group')).toBeUndefined()
	})

	// spec: EDIT-004.5
	it('passes changes, gestures and Black and white on', async () => {
		const { wrapper } = mountPanel(layout, { group: 'colour' })

		await wrapper.get('[data-param=vibrance] input').trigger('keydown', { key: 'ArrowLeft' })
		wrapper.get<HTMLInputElement>('.edit-group__switch input').element.click()

		expect(wrapper.emitted('change')).toEqual([['vibrance', -1]])
		expect(wrapper.emitted('gestureStart')).toHaveLength(1)
		expect(wrapper.emitted('gestureEnd')).toHaveLength(1)
		expect(wrapper.emitted('toggleGrayscale')).toHaveLength(1)
	})

	// spec: EDIT-004.4
	it('takes the rows of the input kind from the registry', () => {
		const temperature = PARAMS.find((spec) => spec.id === 'temperature')!
		const registry = createRegistry([...adjustments, { id: 'kelvin', group: 'colour', domain: 'scene', inputs: ['raw'], params: [temperature], needs: [], glsl: 'return c;', reference: (rgb) => rgb }])
		const { labels, wrapper } = mountPanel(layout, { group: 'colour', source: RAW, settings: neutral(RAW), registry })

		expect(labels()).toEqual(['Temp', 'Vibrance', 'Saturation'])
		expect(wrapper.get('[data-param=temperature] .edit-slider__value').text()).toBe('5200 K')
	})

	it('is disabled as a whole while a save runs, with readable values and open groups', async () => {
		const { wrapper } = mountPanel(layout, { settings: CHANGED, disabled: true })
		const auto = wrapper.get('.edit-panel__auto')

		await auto.trigger('click')
		await wrapper.get('[data-param=exposure] input').trigger('keydown', { key: 'End' })

		expect(wrapper.emitted('auto')).toBeUndefined()
		expect(wrapper.emitted('change')).toBeUndefined()
		expect(auto.attributes('aria-disabled')).toBe('true')
		expect(auto.attributes('data-tip')).toBe('Saving…')
		expect(wrapper.findAll('input[type=range]').map((input) => input.attributes('aria-disabled'))).not.toContain(undefined)
		expect(wrapper.get('[data-param=exposure] .edit-slider__value').text()).toBe('+0.65')
	})

	it('still changes the group while a save runs', async () => {
		const { wrapper, labels } = mountPanel(layout, { disabled: true })
		const control = wrapper.findAll(layout === 'sheet' ? '[role=tab]' : '.edit-group__header')[3]!

		expect(control.attributes('aria-disabled')).toBeUndefined()
		await control.trigger('click')

		expect(wrapper.emitted('update:group')).toEqual([['detail']])
		expect(labels()).toContain('Sharpening')
	})

	it('uses no native title', () => {
		expect(mountPanel(layout).wrapper.html()).not.toContain('title=')
	})
})

describe('EditPanel while nothing can change', () => {
	const REASON = 'Loading the photo…'
	const registryWithLists = createRegistry([...adjustments, { id: 'rawColour', group: 'colour', domain: 'scene', inputs: ['raw'], params: PARAMS.filter((spec) => ['temperature', 'profile'].includes(spec.id)), needs: [], glsl: 'return c;', reference: (rgb) => rgb }])

	// spec: EDIT-004.21
	it('gives the reason on Auto and on every slider, list and switch', () => {
		const { wrapper } = mountPanel('panel', { group: 'colour', source: RAW, settings: neutral(RAW), registry: registryWithLists, disabled: true, waitText: REASON })
		const tips = wrapper.findAll('[data-tip]:not(.edit-group__later, .edit-group__header)').map((each) => each.attributes('data-tip'))

		expect(wrapper.findAll('.edit-slider').length).toBeGreaterThan(0)
		expect(wrapper.findAll('.edit-select-row').length).toBeGreaterThan(0)
		expect(wrapper.findAll('.edit-group__switch').length).toBeGreaterThan(0)
		expect(tips.length).toBeGreaterThan(3)
		expect([...new Set(tips)]).toEqual([REASON])
	})
})
