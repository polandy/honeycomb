// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AlbumMark } from '../../../src/immich/immich-album-done.ts'
import type { Flag } from '../../../src/logic/decision.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ImmichToolbar from '../../../src/components/ImmichToolbar.vue'

enableAutoUnmount(afterEach)

const OPEN: AlbumMark = { done: false, blocked: null, busy: false, empty: false }

function mountToolbar(mark: AlbumMark | null) {
	return mount(ImmichToolbar, { props: { flags: new Set<Flag>(), counts: null, activeFilters: 0, filtersOpen: false, selecting: false, selected: 0, mark } })
}

const row = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.immich-toolbar__album')

describe('ImmichToolbar on an album', () => {
	// spec: IMMICH-005.50
	it('has no album row in the library', () => {
		expect(row(mountToolbar(null)).exists()).toBe(false)
	})

	// spec: IMMICH-005.12, IMMICH-005.14, IMMICH-005.50
	it('offers Mark done on an open album and Reopen on a done one, in the same row', async () => {
		const wrapper = mountToolbar(OPEN)
		expect(row(wrapper).text()).toBe('Mark done')
		await row(wrapper).find('button').trigger('click')

		await wrapper.setProps({ mark: { ...OPEN, done: true } })
		expect(row(wrapper).text()).toBe('Reopen')
		await row(wrapper).find('button').trigger('click')

		expect(wrapper.emitted('toggleDone')).toHaveLength(2)
	})

	// spec: IMMICH-005.50
	it('says why the button is blocked, which then does nothing, and that it is busy while writing', async () => {
		const wrapper = mountToolbar({ ...OPEN, blocked: 'Counting…' })
		const button = () => row(wrapper).find('button')
		expect(button().attributes('aria-disabled')).toBe('true')
		expect(button().attributes('disabled')).toBeUndefined()
		expect(button().attributes('data-tip')).toBe('Mark done: Counting…')
		await button().trigger('click')

		await wrapper.setProps({ mark: { ...OPEN, busy: true } })
		expect(row(wrapper).text()).toBe('Marking…')
		await row(wrapper).find('button').trigger('click')
		await wrapper.setProps({ mark: { ...OPEN, done: true, busy: true } })
		expect(row(wrapper).text()).toBe('Reopening…')
		expect(wrapper.emitted('toggleDone')).toBeUndefined()
	})

	// spec: IMMICH-005.50
	it('keeps the row of an empty album with its button out of sight', () => {
		const wrapper = mountToolbar({ ...OPEN, empty: true })

		expect(row(wrapper).exists()).toBe(true)
		expect(row(wrapper).classes()).toContain('immich-toolbar__album--empty')
	})
})
