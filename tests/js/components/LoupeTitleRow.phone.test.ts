// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

/** The row at a phone's width when `phone`, its save state slot reporting whether it shows the word. */
function mountRow(phone: boolean, props: Record<string, unknown> = {}) {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, flags: { rejected: 22, picked: 98, allDecided: true }, ...props },
		slots: { saveState: '<template #saveState="{ word }"><span class="probe">{{ word }}</span></template>' },
	})
}

describe('LoupeTitleRow: the status line of a phone', () => {
	// spec: LOUPE-001.40
	it('says "All decided" on line 2 once every photo is flagged, and the save state shows its word', () => {
		const wrapper = mountRow(true)

		expect(wrapper.find('.loupe-title-row__status .loupe-title-row__decided').text()).toBe('All decided')
		expect(wrapper.find('.loupe-title-row__status').attributes('data-fit')).toBe('words')
		expect(wrapper.find('.probe').text()).toBe('true')
	})

	// spec: LOUPE-001.40
	it('says nothing of it while a photo is undecided', () => {
		expect(mountRow(true, { flags: { rejected: 22, picked: 97, allDecided: false } }).find('.loupe-title-row__decided').exists()).toBe(false)
	})

	// spec: LOUPE-001.35
	it('leaves the row above 520 px as it was: no "All decided", no fit, the save state without its word', () => {
		const wrapper = mountRow(false)

		expect(wrapper.find('.loupe-title-row__decided').exists()).toBe(false)
		expect(wrapper.find('.loupe-title-row__status').attributes('data-fit')).toBeUndefined()
		expect(wrapper.find('.probe').text()).toBe('false')
	})
})

describe('LoupeTitleRow: the mode label', () => {
	const mode = { view: 'cull', progress: { decided: 7, total: 10 }, switchable: true }

	// spec: BROWSE-002.18
	it('floats below the row on a phone, taking no room in either line', () => {
		const wrapper = mountRow(true, { mode })

		expect(wrapper.findAll('.mode-label')).toHaveLength(1)
		expect(wrapper.find('.floating-mode-label .mode-label').text()).toBe('Cull · 7/10')
		expect(wrapper.find('.loupe-title-row__status .mode-label').exists()).toBe(false)
	})

	// spec: BROWSE-002.18
	it('stands in the control row above 520 px, with the progress', () => {
		const wrapper = mountRow(false, { mode })

		expect(wrapper.findAll('.mode-label')).toHaveLength(1)
		expect(wrapper.find('.floating-mode-label').exists()).toBe(false)
		expect(wrapper.find('.mode-label').text()).toBe('Cull · 7/10')
	})
})

describe('LoupeTitleRow: the mode label on a narrow window that is no phone', () => {
	// spec: BROWSE-002.18
	it('floats below the row, which keeps its phone-free layout', () => {
		vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 1099px)', addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const wrapper = mount(LoupeTitleRow, {
			props: { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, mode: { view: 'browse', progress: null, switchable: true } },
		})

		expect(wrapper.findAll('.mode-label')).toHaveLength(1)
		expect(wrapper.find('.floating-mode-label .mode-label').text()).toBe('Browse')
		expect(wrapper.find('.loupe-title-row__status').attributes('data-fit')).toBeUndefined()
	})
})

describe('LoupeTitleRow: what hangs under the row beside the floating mode label', () => {
	const mode = { view: 'browse', progress: null, switchable: true }
	const context = { segments: [{ label: 'Library', to: { kind: 'library' } }], state: null }

	// spec: BROWSE-002.18
	it('leaves the label out while the path sheet is open', async () => {
		const wrapper = mountRow(true, { mode, context })

		await wrapper.find('.loupe-title-row__name-button').trigger('click')
		expect(wrapper.find('.floating-mode-label').exists()).toBe(false)

		await wrapper.find('.loupe-title-row__name-button').trigger('click')
		expect(wrapper.find('.floating-mode-label').exists()).toBe(true)
	})

	// spec: BROWSE-002.18
	it('leaves the label out while the first-series hint shows', async () => {
		const wrapper = mountRow(true, { mode, series: { position: 1, count: 3 }, seriesHint: true })

		expect(wrapper.find('.floating-mode-label').exists()).toBe(false)

		await wrapper.setProps({ seriesHint: false })
		expect(wrapper.find('.floating-mode-label').exists()).toBe(true)
	})
})
