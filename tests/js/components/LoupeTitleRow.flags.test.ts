// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'

enableAutoUnmount(afterEach)

function mountRow(props: Record<string, unknown>) {
	return mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, ...props },
	})
}
const text = (wrapper: ReturnType<typeof mountRow>, selector: string) => wrapper.find(selector).text()

describe('LoupeTitleRow: the flags set', () => {
	// spec: LOUPE-001.40
	it('reads the position and the flags in their own words', () => {
		const wrapper = mountRow({ flags: { rejected: 22, picked: 1, total: 23 } })

		expect(text(wrapper, '.loupe-title-row__count')).toBe('37 of 120')
		expect(text(wrapper, '.loupe-title-row__flags')).toBe('22 rejected · 1 picked')
		expect(wrapper.text()).not.toContain('decided')
	})

	// spec: LOUPE-001.40
	it('says zero as well, and groups multi-digit counts', () => {
		expect(text(mountRow({ flags: { rejected: 0, picked: 0, total: 1 } }), '.loupe-title-row__flags')).toBe('0 rejected · 0 picked')
		expect(text(mountRow({ flags: { rejected: 1234, picked: 10, total: 1244 } }), '.loupe-title-row__flags')).toBe('1,234 rejected · 10 picked')
	})

	// spec: LOUPE-001.51
	it.each([[1, '1'], [999, '999'], [1000, '1,000']])('keeps the room of %i in each count, whatever is flagged and shown', (total, widest) => {
		const wrapper = mountRow({ index: 0, count: 1, flags: { rejected: 0, picked: 1, total } })

		expect(wrapper.find('.loupe-title-row__words [data-room]').attributes('data-room')).toBe(`${widest} rejected · ${widest} picked`)
		expect(wrapper.findAll('.loupe-title-row__flag [data-room]').map((room) => room.attributes('data-room'))).toEqual([widest, widest])
	})

	// spec: LOUPE-001.40
	it('reads "1 of 1" for a one-photo folder', () => {
		const wrapper = mountRow({ index: 0, count: 1, flags: { rejected: 1, picked: 0, total: 1 } })

		expect(text(wrapper, '.loupe-title-row__count')).toBe('1 of 1')
		expect(text(wrapper, '.loupe-title-row__flags')).toBe('1 rejected · 0 picked')
	})

	// spec: LOUPE-001.40
	it('shows no flags where the loupe is given none (Browse, results, a source that pages)', () => {
		expect(mountRow({}).find('.loupe-title-row__flags').exists()).toBe(false)
		expect(text(mountRow({}), '.loupe-title-row__count')).toBe('37 of 120')
	})

	// spec: LOUPE-001.38
	it('keeps counting results over a search', () => {
		const wrapper = mountRow({ results: { folder: '/P', running: false }, flags: null })

		expect(text(wrapper, '.loupe-title-row__count')).toBe('37 / 120 results')
		expect(wrapper.find('.loupe-title-row__flags').exists()).toBe(false)
	})

	// spec: LOUPE-001.40
	it('keeps the position in the view while the flags count the folder set', () => {
		const wrapper = mountRow({ index: 2, count: 5, flags: { rejected: 40, picked: 3, total: 43 } })

		expect(text(wrapper, '.loupe-title-row__count')).toBe('3 of 5')
		expect(text(wrapper, '.loupe-title-row__flags')).toBe('40 rejected · 3 picked')
	})
})
