// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderMatch } from '../../../src/logic/search-query.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import SearchResults from '../../../src/components/SearchResults.vue'

const DOLOMITES: FolderMatch = { name: '2026-10-12 Dolomites', path: '/Photos/2026/2026-10-12 Dolomites', parent: '/Photos/2026', photos: 1234 }
const SEVEN: FolderMatch[] = Array.from({ length: 7 }, (_, i) => ({ name: `Dolo ${i}`, path: `/P/Dolo ${i}`, parent: '/P', photos: 1 }))

/** The results for "dolo" with `shown` of `folders` rows on screen. */
const results = (folders: readonly FolderMatch[], shown = folders, stale = false, photos: number | null = null) => mount(SearchResults, { props: { query: 'dolo', folders, shown, stale, empty: false, folderScope: null, photos }, attachTo: document.body })

/** Presses `key` on the element and returns whether the results took it. */
function press(element: Element, key: string) {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	element.dispatchEvent(event)
	return event.defaultPrevented
}

enableAutoUnmount(afterEach)

describe('SearchResults', () => {
	// spec: SEARCH-003.1
	it('heads the folder rows with Folders (n) and offers Show all for the rest', async () => {
		const wrapper = results(SEVEN, SEVEN.slice(0, 5))

		expect(wrapper.find('h2').text()).toBe('Folders (7)')
		expect(wrapper.findAll('.search-results__folder')).toHaveLength(5)
		const all = wrapper.find('.search-results__all')
		expect(all.text()).toBe('Show all 7 folders')
		await all.trigger('click')

		expect(wrapper.emitted('showAll')).toEqual([[]])
	})

	// spec: SEARCH-003.1
	it('heads the photo results with Photos (n) below the folder rows', () => {
		const headings = results(SEVEN, SEVEN.slice(0, 5), false, 1234).findAll('h2').map((heading) => heading.text())

		expect(headings).toEqual(['Folders (7)', 'Photos (1,234)'])
	})

	it('shows no photo heading before a photo is found or the run starts', () => {
		expect(results(SEVEN).findAll('h2').map((heading) => heading.text())).toEqual(['Folders (7)'])
	})

	it('offers no Show all when every row shows', () => {
		expect(results(SEVEN).find('.search-results__all').exists()).toBe(false)
	})

	it('shows the name with the match marked, the parent path, the photo count and Open', () => {
		const row = results([DOLOMITES]).find('.search-results__folder')

		expect(row.find('mark').text()).toBe('Dolo')
		expect(row.find('.search-results__name').text()).toBe('2026-10-12 Dolomites')
		expect(row.find('.search-results__parent').text()).toBe('in /Photos/2026')
		expect(row.find('.search-results__count').text()).toBe('1,234 photos')
		expect(row.find('.search-results__open').text()).toBe('Open')
		expect(row.attributes('aria-label')).toBe('Open 2026-10-12 Dolomites in /Photos/2026')
	})

	it('names the library as the parent of a library root', () => {
		const root = results([{ name: 'Dolomites', path: '/Dolomites', parent: null, photos: 1 }])

		expect(root.find('.search-results__parent').text()).toBe('in Library')
		expect(root.find('.search-results__count').text()).toBe('1 photo')
	})

	it('asks for the folder of the row pressed', async () => {
		const wrapper = results([DOLOMITES])

		await wrapper.find('.search-results__folder').trigger('click')

		expect(wrapper.emitted('open')).toEqual([['/Photos/2026/2026-10-12 Dolomites']])
	})

	it('says Folders (0) when no folder matches', () => {
		const wrapper = results([])

		expect(wrapper.find('h2').text()).toBe('Folders (0)')
		expect(wrapper.findAll('.search-results__folder')).toHaveLength(0)
	})

	it('dims stale results', () => {
		expect(results([DOLOMITES], [DOLOMITES], true).classes()).toContain('search-results--stale')
		expect(results([DOLOMITES]).classes()).not.toContain('search-results--stale')
	})

	// spec: SEARCH-002.4
	it('says nothing matches and offers the whole library and Clear search after an empty run in a folder', async () => {
		const wrapper = mount(SearchResults, { props: { query: 'xyzzy', folders: [], shown: [], stale: false, empty: true, folderScope: '2026' } })
		const state = wrapper.find('.search-results__empty')

		expect(state.find('strong').text()).toBe('No photo or folder matches “xyzzy”')
		expect(state.find('p').text()).toBe('Search looks at folder names and file names inside “2026”. Check the spelling or use fewer letters.')
		expect(wrapper.find('h2').exists()).toBe(false)
		const buttons = state.findAll('button')
		expect(buttons.map((button) => button.text())).toEqual(['Search the whole library', 'Clear search'])
		await buttons[0]!.trigger('click')
		await buttons[1]!.trigger('click')

		expect(wrapper.emitted('searchLibrary')).toEqual([[]])
		expect(wrapper.emitted('clear')).toEqual([[]])
	})

	// spec: SEARCH-002.4
	it('offers only Clear search after an empty run over the library', () => {
		const state = mount(SearchResults, { props: { query: 'xyzzy', folders: [], shown: [], stale: false, empty: true, folderScope: null } }).find('.search-results__empty')

		expect(state.find('p').text()).toBe('Search looks at folder names and file names. Check the spelling or use fewer letters.')
		expect(state.findAll('button').map((button) => button.text())).toEqual(['Clear search'])
	})

	it('says no found photo passes the filter below the folder rows and offers every found photo', async () => {
		const wrapper = mount(SearchResults, { props: { query: 'dolo', folders: SEVEN, shown: SEVEN, stale: false, empty: false, folderScope: null, photos: 0, filteredOut: true } })
		const state = wrapper.find('.search-results__filtered-out')

		expect(wrapper.findAll('.search-results__folder')).toHaveLength(7)
		expect(state.find('p').text()).toBe('No found photo passes the filter.')
		await state.find('button').trigger('click')

		expect(state.find('button').text()).toBe('Show all found photos')
		expect(wrapper.emitted('showAllFound')).toEqual([[]])
		expect(results(SEVEN).find('.search-results__filtered-out').exists()).toBe(false)
	})

	// spec: SEARCH-003.10
	it('steps the folder rows by Down and Up and hands Up on the first row back to the field', () => {
		const wrapper = results(SEVEN, SEVEN.slice(0, 3))
		const rows = wrapper.findAll('.search-results__folder').map((row) => row.element as HTMLElement)

		expect(wrapper.vm.focusFirst()).toBe(true)
		expect(document.activeElement).toBe(rows[0])
		expect(press(rows[0]!, 'ArrowDown')).toBe(true)
		expect(document.activeElement).toBe(rows[1])
		expect(press(rows[1]!, 'ArrowUp')).toBe(true)
		expect(document.activeElement).toBe(rows[0])
		expect(wrapper.emitted('up')).toBeUndefined()

		expect(press(rows[0]!, 'ArrowUp')).toBe(true)
		expect(wrapper.emitted('up')).toEqual([[]])
	})

	it('keeps the focus on the last row on Down', () => {
		const wrapper = results(SEVEN, SEVEN.slice(0, 2))
		const rows = wrapper.findAll('.search-results__folder').map((row) => row.element as HTMLElement)
		rows[1]!.focus()

		expect(press(rows[1]!, 'ArrowDown')).toBe(true)
		expect(document.activeElement).toBe(rows[1])
	})

	it('has no result to focus without a folder row', () => {
		const wrapper = mount(SearchResults, { props: { query: 'xyzzy', folders: [], shown: [], stale: false, empty: true, folderScope: null } })

		expect(wrapper.vm.focusFirst()).toBe(false)
	})
})
