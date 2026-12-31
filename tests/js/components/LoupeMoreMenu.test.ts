// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import { ActionsStub } from './stubs.ts'

enableAutoUnmount(afterEach)

function mountMenu(props: Partial<{ movable: boolean, downloadable: boolean, downloadBusy: boolean, rotatable: boolean, filmstripOpen: boolean, flagButtonsShown: boolean, fullscreen: boolean | null, navigationShown: boolean | null, compareWith: readonly string[], showInFolder: boolean, switchFrom: 'browse' | 'cull' | null }> = {}) {
	return mount(LoupeMoreMenu, {
		props: { movable: true, downloadable: true, filmstripOpen: true, flagButtonsShown: false, ...props },
		global: { stubs: { NcActions: ActionsStub } },
	})
}
const entries = (wrapper: ReturnType<typeof mountMenu>) => wrapper.findAll('li').map((li) => li.text())

describe('LoupeMoreMenu', () => {
	// spec: LOUPE-001.31
	it('is the More menu with Move, the filmstrip and the flag buttons', () => {
		const wrapper = mountMenu()

		expect(wrapper.find('[data-actions]').attributes('data-actions')).toBe('More')
		expect(entries(wrapper)).toEqual(['Move this photo', 'Download this photo', 'Filmstrip', 'Show flag buttons'])
	})

	// spec: LOUPE-001.35
	it('adds Fullscreen and Nextcloud navigation when the header folds them in, and emits their toggles', async () => {
		const wrapper = mountMenu({ fullscreen: false, navigationShown: true })

		expect(entries(wrapper)).toEqual(['Move this photo', 'Download this photo', 'Filmstrip', 'Show flag buttons', 'Fullscreen', 'Nextcloud navigation'])
		const boxes = wrapper.findAll('input[type="checkbox"]')
		await boxes[2]!.setValue(true)
		await boxes[3]!.setValue(false)
		expect(wrapper.emitted('toggleFullscreen')).toHaveLength(1)
		expect(wrapper.emitted('update:navigationShown')).toEqual([[false]])
	})

	// spec: LOUPE-001.51
	it('offers Show in folder when the header folds it in, and asks for it', async () => {
		const wrapper = mountMenu({ showInFolder: true })

		expect(entries(wrapper)[0]).toBe('Show in folder')
		await wrapper.findAll('button')[0]!.trigger('click')
		expect(wrapper.emitted('showInFolder')).toHaveLength(1)
	})

	// spec: BROWSE-002.1
	it('offers the other view and asks for it, and none where the page has no views', async () => {
		const wrapper = mountMenu({ switchFrom: 'browse' })

		expect(entries(wrapper)[0]).toBe('Switch to Cull view')
		await wrapper.findAll('button')[0]!.trigger('click')
		expect(wrapper.emitted('switchView')).toEqual([[]])
		expect(entries(mountMenu({ switchFrom: 'cull' }))[0]).toBe('Switch to Browse view')
		expect(entries(mountMenu({ switchFrom: null })).join()).not.toContain('Switch to')
	})

	// spec: LOUPE-001.31
	it('leaves Move out where the source cannot move', () => {
		expect(entries(mountMenu({ movable: false }))).toEqual(['Download this photo', 'Filmstrip', 'Show flag buttons'])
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

		await wrapper.findAll('button')[0]!.trigger('click')
		await filmstrip!.setValue(false)
		await flags!.setValue(true)

		expect(wrapper.emitted('move')).toHaveLength(1)
		expect(wrapper.emitted('update:filmstripOpen')).toEqual([[false]])
		expect(wrapper.emitted('update:flagButtonsShown')).toEqual([[true]])
	})

	// spec: DOWNLOAD-001.13
	// spec: DOWNLOAD-001.16
	it('asks to download the photo from its one entry, with no sidecar choice', async () => {
		const wrapper = mountMenu()

		await wrapper.findAll('button')[1]!.trigger('click')

		expect(wrapper.emitted('download')).toEqual([[]])
	})

	// spec: DOWNLOAD-001.13
	it('offers no download where the source has none', () => {
		expect(entries(mountMenu({ downloadable: false }))).toEqual(['Move this photo', 'Filmstrip', 'Show flag buttons'])
	})

	// spec: DOWNLOAD-001.15
	it('shows the download entry busy and disabled while a download is prepared', () => {
		const wrapper = mountMenu({ downloadBusy: true })

		expect(entries(wrapper)[1]).toBe('Preparing the download…')
		expect(wrapper.findAll('button')[1]!.attributes('aria-disabled')).toBe('true')
	})

	// spec: SERIES-010.13
	it('offers Compare with each other photo of the series first, and names the one picked', async () => {
		const wrapper = mountMenu({ compareWith: ['IMG_1', 'IMG_3'] })

		expect(entries(wrapper).slice(0, 3)).toEqual(['Compare with IMG_1', 'Compare with IMG_3', 'Move this photo'])
		await wrapper.findAll('li button')[1]!.trigger('click')

		expect(wrapper.emitted('compareWith')).toEqual([[1]])
	})
})

describe('LoupeMoreMenu rotation', () => {
	// spec: LOUPE-004.1
	it('offers Rotate left and Rotate right where the source rotates, and emits the direction', async () => {
		const wrapper = mountMenu({ rotatable: true })

		expect(entries(wrapper)).toEqual(['Move this photo', 'Download this photo', 'Rotate left', 'Rotate right', 'Filmstrip', 'Show flag buttons'])
		await wrapper.findAll('li')[2]!.find('button').trigger('click')
		await wrapper.findAll('li')[3]!.find('button').trigger('click')
		expect(wrapper.emitted('rotate')).toEqual([['left'], ['right']])
	})

	// spec: LOUPE-004.1
	it('offers no rotation by default', () => {
		expect(entries(mountMenu())).not.toContain('Rotate left')
	})
})
