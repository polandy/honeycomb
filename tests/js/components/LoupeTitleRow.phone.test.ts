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
