// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { NewsSection } from '../../../src/whatsnew/news.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import WhatsNewCard from '../../../src/whatsnew/WhatsNewCard.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'

enableAutoUnmount(afterEach)
beforeEach(installMarkedCatalogue)
afterEach(() => {
	uninstallMarkedCatalogue()
	document.body.replaceChildren()
})

const plain = (text: string) => text.replaceAll(TRANSLATED_MARK, '').trim()
const section = (version: string, ...titles: string[]): NewsSection => ({ version, points: titles.map((title) => ({ title: `${title}.`, text: `How ${title} works.`, place: 'Loupe > Edit' })) })

/** The card on a page with the folder list and one control before it. */
function mountCard(sections: NewsSection[], version = sections[0]!.version, shown = true) {
	const before = document.createElement('button')
	const folders = document.createElement('div')
	folders.className = 'folders-screen'
	folders.tabIndex = -1
	document.body.append(before, folders)
	const wrapper = mount(WhatsNewCard, { props: { shown, sections, version }, attachTo: document.body, global: { stubs: { transition: false } } })
	const button = (name: string) => wrapper.findAll('button').find((each) => plain(each.text()) === name)!
	return { wrapper, before, folders, button }
}

describe('WhatsNewCard', () => {
	// spec: APP-007.5, APP-007.10
	it('is a named region with the version, each point, its sentence and where it is, and no version headings for one release', () => {
		const { wrapper } = mountCard([section('0.23.0', 'Crop', 'Export')])
		const region = wrapper.find('section')

		expect(plain(document.getElementById(region.attributes('aria-labelledby')!)!.textContent!)).toBe('What\'s new')
		expect(region.text()).toContain('honeycomb 0.23.0')
		expect(region.findAll('strong').map((each) => each.text())).toEqual(['Crop', 'Export'])
		expect(region.findAll('li')[0]!.text()).toMatch(/How Crop works\.\s*Loupe › Edit/)
		expect(region.findAll('h3')).toHaveLength(0)
	})

	// spec: APP-007.10
	it('names no place for a point that is everywhere', () => {
		const { wrapper } = mountCard([{ version: '0.23.0', points: [{ title: 'Tips.', text: 'Hover a control.', place: 'everywhere' }] }])

		expect(wrapper.find('li').text()).toBe('TipsHover a control.')
	})

	// spec: APP-007.5
	it('heads each of several releases with its version, the older ones without their sentences', () => {
		const { wrapper } = mountCard([section('0.23.0', 'Crop'), section('0.22.0', 'Scan')])

		expect(wrapper.findAll('h3').map((each) => each.text())).toEqual(['0.23.0', '0.22.0'])
		expect(wrapper.text()).toContain('How Crop works.')
		expect(wrapper.text()).toContain('Scan')
		expect(wrapper.text()).not.toContain('How Scan works.')
	})

	// spec: APP-007.7
	it('heads a skipped release with its version when the running one has nothing to see', () => {
		const { wrapper } = mountCard([section('0.22.0', 'Scan')], '0.22.1')

		expect(wrapper.text()).toContain('honeycomb 0.22.1')
		expect(wrapper.findAll('h3').map((each) => each.text())).toEqual(['0.22.0'])
	})

	// spec: APP-007.10, APP-007.11
	it('asks to close by Got it and for the full list by More in About', async () => {
		const { wrapper, button } = mountCard([section('0.23.0', 'Crop')])

		await button('More in About').trigger('click')
		await button('Got it').trigger('click')

		expect(wrapper.emitted()).toMatchObject({ more: [[]], close: [[]] })
	})

	// spec: APP-007.13
	it('leaves the focus alone when it comes and goes without having it', async () => {
		const { wrapper, before } = mountCard([section('0.23.0', 'Crop')], '0.23.0', false)
		expect(wrapper.find('section').exists()).toBe(false)
		before.focus()

		await wrapper.setProps({ shown: true })
		expect(wrapper.find('section').exists()).toBe(true)
		expect(document.activeElement).toBe(before)

		await wrapper.setProps({ shown: false })
		expect(document.activeElement).toBe(before)
	})

	// spec: APP-007.13
	it('gives the focus back to the control it came from, else to the folder list', async () => {
		const { wrapper, before, folders, button } = mountCard([section('0.23.0', 'Crop')])
		const enter = (from: HTMLElement | null) => {
			button('Got it').element.focus()
			button('Got it').element.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: from }))
		}

		enter(before)
		await wrapper.setProps({ shown: false })
		expect(document.activeElement).toBe(before)

		await wrapper.setProps({ shown: true })
		enter(null)
		await wrapper.setProps({ shown: false })
		expect(document.activeElement).toBe(folders)
	})

	// spec: APP-007.13
	it('gives the focus to the folder list when the control it came from is gone', async () => {
		const { wrapper, before, folders, button } = mountCard([section('0.23.0', 'Crop')])
		button('Got it').element.focus()
		button('Got it').element.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: before }))
		before.remove()

		await wrapper.setProps({ shown: false })

		expect(document.activeElement).toBe(folders)
	})
})
