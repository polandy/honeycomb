// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchStrip from '../../../src/components/SearchStrip.vue'

const UNREADABLE = [{ path: '/Photos/NAS', reason: 'unavailable' }, { path: '/Photos/Old', reason: 'not-readable' }]
const IDLE = { state: 'idle', first: '', second: '', percent: 0 } as const

/** The strip with the scope Library, the folder 2026 selected. */
const strip = (props: Partial<InstanceType<typeof SearchStrip>['$props']> = {}) => mount(SearchStrip, { props: { scope: 'library', folder: '2026', short: false, status: IDLE, unreadable: [], ...props } })

describe('SearchStrip', () => {
	// spec: SEARCH-001.3
	it('shows the group Search in with Library pressed by default', () => {
		const group = strip().find('[role=group]')

		expect(group.attributes('aria-label')).toBe('Search in')
		expect(group.findAll('button').map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([
			['Library', 'true'],
			['This folder', 'false'],
		])
	})

	it('names the selected folder on This folder and asks for the scope pressed', async () => {
		const wrapper = strip()
		const [library, folder] = wrapper.findAll('[role=group] button')

		expect(folder!.attributes('aria-label')).toBe('This folder: 2026')
		await folder!.trigger('click')
		await library!.trigger('click')

		expect(wrapper.emitted('update:scope')).toEqual([['folder']])
	})

	it('disables This folder while the tree has no folder selected', () => {
		const [, folder] = strip({ folder: null }).findAll('[role=group] button')

		expect(folder!.attributes('aria-disabled')).toBe('true')
	})

	it('asks for 2 characters while the field holds fewer', () => {
		expect(strip({ short: true }).find('.search-strip__text').text()).toBe('Type at least 2 characters')
		expect(strip().find('.search-strip__text').text()).toBe('Finds folders by name and photos by file name')
	})

	// spec: SEARCH-002.1
	it('shows a running search with its line, the bar in percent, the folder and Stop', async () => {
		const wrapper = strip({ status: { state: 'running', first: 'Searching 12,400 of 48,000 photos… · 37 photos found', second: 'in /Photos/2026', percent: 26 } })
		const bar = wrapper.find('[role=progressbar]')

		expect(wrapper.find('.search-strip__first').text()).toBe('Searching 12,400 of 48,000 photos… · 37 photos found')
		expect(wrapper.find('.search-strip__second').text()).toBe('in /Photos/2026')
		expect([bar.attributes('aria-valuenow'), bar.attributes('aria-valuemax'), bar.attributes('aria-valuetext')]).toEqual(['26', '100', 'Searching 12,400 of 48,000 photos… · 37 photos found'])
		expect(wrapper.find('.search-strip__text').exists()).toBe(false)
		const buttons = wrapper.findAll('.search-strip__action')
		expect(buttons.map((button) => button.text())).toEqual(['Stop'])
		await buttons[0]!.trigger('click')

		expect(wrapper.emitted('stop')).toEqual([[]])
	})

	// spec: SEARCH-002.3, SEARCH-002.9
	it.each(['done', 'capped'] as const)('shows %s with a full bar and no button', (state) => {
		const wrapper = strip({ status: { state, first: 'Search finished', second: '', percent: 100 } })

		expect(wrapper.find('[role=progressbar]').attributes('aria-valuenow')).toBe('100')
		expect(wrapper.findAll('.search-strip__action')).toEqual([])
		expect(wrapper.find('.search-strip').attributes('data-state')).toBe(state)
	})

	it('offers Search the rest once stopped', async () => {
		const wrapper = strip({ status: { state: 'stopped', first: 'Stopped', second: '', percent: 26 } })
		const buttons = wrapper.findAll('.search-strip__action')

		expect(buttons.map((button) => button.text())).toEqual(['Search the rest'])
		await buttons[0]!.trigger('click')
		expect(wrapper.emitted('rest')).toEqual([[]])
	})

	// spec: SEARCH-002.8
	it('offers Try again once failed', async () => {
		const wrapper = strip({ status: { state: 'failed', first: 'Could not search: the server did not answer', second: '', percent: 26 } })
		const buttons = wrapper.findAll('.search-strip__action')

		expect(buttons.map((button) => button.text())).toEqual(['Try again'])
		await buttons[0]!.trigger('click')
		expect(wrapper.emitted('retry')).toEqual([[]])
	})

	// spec: SEARCH-002.7
	it('lists the unreadable folders with their reasons under Details and tries them again', async () => {
		const wrapper = strip({ status: { state: 'partial', first: 'Search finished · 791 photos · 2 folders could not be read', second: '/Photos/NAS, /Photos/Old', percent: 100 }, unreadable: UNREADABLE })
		const [details, retry] = wrapper.findAll('.search-strip__action')
		expect([details!.text(), retry!.text(), details!.attributes('aria-expanded')]).toEqual(['Details', 'Try again', 'false'])

		await details!.trigger('click')
		const panel = wrapper.find('.search-strip__details')
		expect(details!.attributes('aria-expanded')).toBe('true')
		expect(panel.find('h3').text()).toBe('2 folders could not be read')
		expect(panel.findAll('li').map((item) => item.text())).toEqual(['/Photos/NAS Storage not available', '/Photos/Old No permission to read it'])
		await panel.find('.search-strip__retry').trigger('click')

		expect(wrapper.emitted('retry')).toEqual([[]])
		expect(wrapper.find('.search-strip__details').exists()).toBe(false)
		await retry!.trigger('click')
		expect(wrapper.emitted('retry')).toHaveLength(2)
	})

	it('closes Details with Close and with a second press', async () => {
		const wrapper = strip({ status: { state: 'partial', first: 'Search finished', second: '', percent: 100 }, unreadable: UNREADABLE })
		const details = wrapper.find('.search-strip__action')
		await details.trigger('click')
		await wrapper.find('.search-strip__close').trigger('click')
		expect(wrapper.find('.search-strip__details').exists()).toBe(false)

		await details.trigger('click')
		await details.trigger('click')
		expect(wrapper.find('.search-strip__details').exists()).toBe(false)
	})

	it('shows the hint while short, even with a run behind it', () => {
		const wrapper = strip({ short: true, status: { state: 'stopped', first: 'Stopped', second: '', percent: 10 } })

		expect(wrapper.find('.search-strip__text').text()).toBe('Type at least 2 characters')
		expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
	})
})
