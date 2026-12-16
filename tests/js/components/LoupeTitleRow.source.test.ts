// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LoupeContext } from '../../../src/logic/context-line.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { folderSegments } from '../../../src/logic/context-line.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.unstubAllGlobals()
})

const LONG = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
const LONG_NAME = 'Familienfoto_Dolomiten_Hochtour_Rifugio_Lavaredo_015'
const DEEP: LoupeContext = { segments: folderSegments(`/Photos/2026/Sommer/${LONG}/Auswahl`), state: 'open' }

/** The title row at a phone's width when `phone`, else wide. */
function mountRow(context: LoupeContext | null, phone = false, name = 'IMG_7') {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeTitleRow, {
		props: { name, context, index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true },
	})
}
const segments = (wrapper: ReturnType<typeof mountRow>) => wrapper.findAll('.loupe-context__segment').map((segment) => segment.text())

describe('LoupeTitleRow: the source', () => {
	// spec: LOUPE-001.41, LOUPE-001.42
	it('reads Close, the name, a "·", the path and the state in its one row, with no line under it', () => {
		const wrapper = mountRow({ segments: folderSegments(`/Photos/2026/${LONG}`), state: 'open' })

		const row = wrapper.find('header.loupe-title-row')
		const source = row.find('.loupe-title-row__source')
		expect(Array.from(source.element.children).map((child) => child.classList[0])).toEqual(['loupe-title-row__name', 'loupe-title-row__dot', 'loupe-context'])
		expect(row.element.children[0]!.getAttribute('aria-label')).toBe('Close loupe')
		expect(row.element.children[1]).toBe(source.element)
		expect(source.find('.loupe-title-row__dot').text()).toBe('·')
		expect(segments(wrapper)).toEqual(['Photos', '2026', LONG])
		expect(source.find('.loupe-context__segment--last .loupe-context__tail').text()).toBe('fugio-Lavaredo')
		expect(source.find('.loupe-context__state').text()).toBe('Open')
		expect(wrapper.find('.loupe-context__more').exists()).toBe(false)
		expect(wrapper.findAll('nav.loupe-context')).toHaveLength(1)
	})

	// spec: LOUPE-001.41
	it('shows no state pill for a source without a folder state, and Done for a done folder', () => {
		expect(mountRow({ ...DEEP, state: null }).find('.loupe-context__state').exists()).toBe(false)
		expect(mountRow({ ...DEEP, state: 'done' }).find('.loupe-context__state').text()).toBe('✓ Done')
	})

	// spec: LOUPE-001.41
	it('shows a single-level path as one bold segment without a separator', () => {
		const wrapper = mountRow({ segments: [{ label: 'Library', to: { kind: 'library' } }], state: null })

		expect(segments(wrapper)).toEqual(['Library'])
		expect(wrapper.findAll('.loupe-context__separator')).toHaveLength(0)
		expect(wrapper.find('.loupe-context__segment').classes()).toContain('loupe-context__segment--last')
	})

	// spec: LOUPE-001.41
	it('shows every level of a deep path, only the last one cut in the middle', () => {
		const wrapper = mountRow(DEEP)

		expect(segments(wrapper)).toEqual(['Photos', '2026', 'Sommer', LONG, 'Auswahl'])
		expect(wrapper.findAll('.loupe-context__separator')).toHaveLength(4)
		expect(wrapper.findAll('.loupe-context__segment--last')).toHaveLength(1)
		expect(wrapper.findAll('.loupe-context__tail')).toHaveLength(1)
		expect(wrapper.find('.loupe-context__segment--last .loupe-context__tail').text()).toBe('wahl')
	})

	// spec: LOUPE-001.41
	it('cuts the name in the middle and keeps its last 14 characters', () => {
		const name = mountRow(DEEP, false, LONG_NAME).find('.loupe-title-row__name')

		expect(name.find('.loupe-title-row__name-head').text()).toBe('Familienfoto_Dolomiten_Hochtour_Rifugi')
		expect(name.find('.loupe-title-row__name-tail').text()).toBe('o_Lavaredo_015')
		expect(name.text()).toBe(LONG_NAME)
		expect(name.attributes('aria-label')).toBe(LONG_NAME)
	})

	// spec: LOUPE-001.41
	it('leads a tapped level to its place', async () => {
		const wrapper = mountRow(DEEP)

		await wrapper.findAll('.loupe-context__segment')[1]!.trigger('click')
		expect(wrapper.emitted('openContext')).toEqual([[{ kind: 'folder', path: '/Photos/2026' }]])
	})

	// spec: LOUPE-001.41
	it('shows no path and no state at 520 px or less, and the name opens the sheet with every level and the state', async () => {
		const wrapper = mountRow({ ...DEEP, state: 'done' }, true, LONG_NAME)

		expect(wrapper.find('.loupe-title-row__dot').exists()).toBe(false)
		expect(wrapper.findAll('.loupe-context__segment')).toHaveLength(0)
		expect(wrapper.find('.loupe-context__state').exists()).toBe(false)
		const name = wrapper.find('.loupe-title-row__name button')
		expect(name.text()).toBe(LONG_NAME)
		expect(name.attributes('aria-label')).toBe(LONG_NAME)
		expect(name.attributes('aria-expanded')).toBe('false')
		await name.trigger('click')
		expect(name.attributes('aria-expanded')).toBe('true')
		expect(wrapper.findAll('.loupe-context__level').map((level) => level.text())).toEqual(['Photos', '2026', 'Sommer', LONG, 'Auswahl'])
		expect(wrapper.find('.loupe-context__sheet-state').text()).toBe('Folder ✓ Done')
		await wrapper.findAll('.loupe-context__level')[2]!.trigger('click')
		expect(wrapper.emitted('openContext')).toEqual([[{ kind: 'folder', path: '/Photos/2026/Sommer' }]])
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
		expect(name.attributes('aria-expanded')).toBe('false')
	})

	// spec: LOUPE-001.41
	it('closes the sheet when the photo\'s path changes', async () => {
		const wrapper = mountRow(DEEP, true)

		await wrapper.find('.loupe-title-row__name button').trigger('click')
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(true)
		await wrapper.setProps({ context: { segments: folderSegments('/Photos/2025/Lake'), state: 'open' } })
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
		expect(wrapper.find('.loupe-title-row__name button').attributes('aria-expanded')).toBe('false')
	})

	// spec: LOUPE-001.41
	it('opens and closes the sheet once per tap on the name, in a touch tap\'s event order, while the same path comes again in between', async () => {
		const wrapper = mountRow(DEEP, true)
		const name = wrapper.find('.loupe-title-row__name button')
		const tap = async () => {
			for (const event of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'mousedown', 'mouseup', 'click']) {
				await name.trigger(event)
			}
		}

		await tap()
		expect(name.attributes('aria-expanded')).toBe('true')
		await wrapper.setProps({ context: { segments: folderSegments(`/Photos/2026/Sommer/${LONG}/Auswahl`), state: 'open' } })
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(true)
		await tap()
		expect(name.attributes('aria-expanded')).toBe('false')
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('keeps the name plain text without a source, also on a phone', () => {
		const wide = mountRow(null)
		expect(wide.find('.loupe-title-row__dot').exists()).toBe(false)
		expect(wide.find('.loupe-context').exists()).toBe(false)
		const phone = mountRow(null, true)
		expect(phone.find('.loupe-title-row__name button').exists()).toBe(false)
		expect(phone.find('.loupe-title-row__name').text()).toBe('IMG_7')
	})

	// spec: LOUPE-001.41
	it('lets the name open the sheet where the row has no room even for the path\'s "…"', async () => {
		const wrapper = mountRow(DEEP, false, LONG_NAME)
		expect(wrapper.find('.loupe-title-row__name button').exists()).toBe(false)

		wrapper.findComponent({ name: 'LoupeContextLine' }).vm.$emit('crowded', true)
		await wrapper.vm.$nextTick()
		const name = wrapper.find('.loupe-title-row__name button')
		expect(wrapper.find('.loupe-title-row__dot').exists()).toBe(false)
		await name.trigger('click')
		expect(wrapper.findAll('.loupe-context__level').map((level) => level.text())).toEqual(['Photos', '2026', 'Sommer', LONG, 'Auswahl'])
	})
})
