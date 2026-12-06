// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import { ActionsStub } from './stubs.ts'

enableAutoUnmount(afterEach)

function mountMenu(props: Partial<{ movable: boolean, filmstripOpen: boolean, flagButtonsShown: boolean, fullscreen: boolean | null, navigationShown: boolean | null }> = {}) {
	return mount(LoupeMoreMenu, {
		props: { movable: true, filmstripOpen: true, flagButtonsShown: false, ...props },
		global: { stubs: { NcActions: ActionsStub } },
	})
}
const entries = (wrapper: ReturnType<typeof mountMenu>) => wrapper.findAll('li').map((li) => li.text())

describe('LoupeMoreMenu', () => {
	// spec: LOUPE-001.31
	it('is the More menu with Move, the filmstrip and the flag buttons', () => {
		const wrapper = mountMenu()

		expect(wrapper.find('[data-actions]').attributes('data-actions')).toBe('More')
		expect(entries(wrapper)).toEqual(['Move this photo', 'Filmstrip', 'Show flag buttons'])
	})

	// spec: LOUPE-001.35
	it('adds Fullscreen and Nextcloud navigation when the header folds them in, and emits their toggles', async () => {
		const wrapper = mountMenu({ fullscreen: false, navigationShown: true })

		expect(entries(wrapper)).toEqual(['Move this photo', 'Filmstrip', 'Show flag buttons', 'Fullscreen', 'Nextcloud navigation'])
		const boxes = wrapper.findAll('input[type="checkbox"]')
		await boxes[2]!.setValue(true)
		await boxes[3]!.setValue(false)
		expect(wrapper.emitted('toggleFullscreen')).toHaveLength(1)
		expect(wrapper.emitted('update:navigationShown')).toEqual([[false]])
	})

	// spec: LOUPE-001.31
	it('leaves Move out where the source cannot move', () => {
		expect(entries(mountMenu({ movable: false }))).toEqual(['Filmstrip', 'Show flag buttons'])
	})

	// spec: LOUPE-001.31
	it('shows each toggle as checked while its panel shows', () => {
		const checked = (wrapper: ReturnType<typeof mountMenu>) => wrapper.findAll('input[type="checkbox"]').map((box) => (box.element as HTMLInputElement).checked)

		expect(checked(mountMenu({ filmstripOpen: true, flagButtonsShown: false }))).toEqual([true, false])
		expect(checked(mountMenu({ filmstripOpen: false, flagButtonsShown: true }))).toEqual([false, true])
	})

	// spec: LOUPE-001.31
	it('asks to move, and flips the filmstrip and the flag buttons', async () => {
		const wrapper = mountMenu({ filmstripOpen: true, flagButtonsShown: false })
		const [filmstrip, flags] = wrapper.findAll('input[type="checkbox"]')

		await wrapper.find('button').trigger('click')
		await filmstrip!.setValue(false)
		await flags!.setValue(true)

		expect(wrapper.emitted('move')).toHaveLength(1)
		expect(wrapper.emitted('update:filmstripOpen')).toEqual([[false]])
		expect(wrapper.emitted('update:flagButtonsShown')).toEqual([[true]])
	})
})
