// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mountToolbar } from './grid-toolbar-mount.ts'

const TRIP = { paths: ['/Photos/Trip'], subfolders: false }
const DONE_AT = Date.UTC(2026, 11, 6, 9) / 1000

const markButton = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('[data-mark-done]')

describe('GridToolbar: the open folder\'s done controls', () => {
	// spec: FOLDERS-008.15
	it('offers a quiet Mark done right of the progress, its tooltip naming the undecided photos', async () => {
		const wrapper = mountToolbar(TRIP, 1, {}, true, { state: 'open', undecided: 98, at: null })
		const button = markButton(wrapper)

		expect(button.text()).toBe('Mark done')
		expect(button.classes()).toContain('button-vue--secondary')
		expect(button.attributes('data-tip')).toBe('98 photos are still undecided; the folder can be marked done anyway')
		expect(wrapper.find('.grid-toolbar__row--view .cull-progress ~ [data-mark-done]').exists()).toBe(true)
		expect(wrapper.find('[data-done-badge]').exists()).toBe(false)
		await button.trigger('click')
		expect(wrapper.emitted('markDone')).toHaveLength(1)
	})

	// spec: FOLDERS-008.16
	it('makes Mark done primary once every photo is decided', () => {
		const button = markButton(mountToolbar(TRIP, 1, {}, true, { state: 'complete', undecided: 0, at: null }))

		expect(button.classes()).toContain('button-vue--primary')
		expect(button.attributes('data-tip')).toBe('Mark this folder done')
	})

	// spec: FOLDERS-008.17, FOLDERS-008.18
	it('shows a done folder\'s badge beside its name and Reopen in place of Mark done', async () => {
		const wrapper = mountToolbar(TRIP, 1, {}, true, { state: 'done', undecided: 0, at: DONE_AT })
		const reopen = wrapper.find('[data-reopen]')

		expect(wrapper.find('.grid-toolbar__set + [data-done-badge]').text()).toBe('Done · 2026-12-06')
		expect(markButton(wrapper).exists()).toBe(false)
		expect(reopen.text()).toBe('Reopen')
		await reopen.trigger('click')
		expect(wrapper.emitted('reopen')).toHaveLength(1)
	})

	// spec: FOLDERS-008.19
	it('offers neither without done controls', () => {
		const wrapper = mountToolbar(TRIP)

		expect(markButton(wrapper).exists()).toBe(false)
		expect(wrapper.find('[data-reopen]').exists()).toBe(false)
		expect(wrapper.find('[data-done-badge]').exists()).toBe(false)
	})

	// spec: BROWSE-001.13
	it('offers Mark done and Reopen in the More menu for a phone', async () => {
		const open = mountToolbar(TRIP, 1, {}, true, { state: 'open', undecided: 98, at: null })
		const mark = open.find('.grid-more-menu__phone[data-menu-mark-done]')
		expect(mark.text()).toBe('Mark done')
		await mark.trigger('click')
		expect(open.emitted('markDone')).toHaveLength(1)

		const done = mountToolbar(TRIP, 1, {}, true, { state: 'done', undecided: 0, at: DONE_AT })
		const reopen = done.find('.grid-more-menu__phone[data-menu-reopen]')
		expect(reopen.text()).toBe('Reopen')
		expect(done.find('[data-menu-mark-done]').exists()).toBe(false)
		await reopen.trigger('click')
		expect(done.emitted('reopen')).toHaveLength(1)
	})

	it('offers neither in the More menu where the grid may not mark the folder', () => {
		const wrapper = mountToolbar(TRIP, 1, {}, true, null)

		expect(wrapper.find('[data-menu-mark-done], [data-menu-reopen]').exists()).toBe(false)
	})
})
