// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { crumbs, fakeList, MARK, mountScreen, showAll, showSuggested } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'
import { row } from './logic/folder-fixtures.ts'

const ROWS = [
	row({ fileId: 1, path: '/Photos/2024' }),
	row({ fileId: 2, path: '/Photos/2024/Jura', photos: 3 }),
	row({ fileId: 3, path: '/Photos/2024/Iceland/Day 1' }),
	row({ fileId: 4, path: '/Photos/2024/Iceland/Day 2' }),
	row({ fileId: 5, path: '/Photos/Summer/Brittany/Coast/Rocks' }),
	row({ fileId: 6, path: '/Photos/Summer/Brittany/Coast/Sand' }),
	row({ fileId: 7, path: '/Photos/Summer/Brittany/Town' }),
	row({ fileId: 8, path: '/Photos/Summer/Alps' }),
]

const up = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find(`.folder-level-header [aria-label="${MARK}Up"]`)
const title = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find('.folder-level-header .page-title-row__title')
const cullLevel = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find('.folder-level-header .page-title-row__actions button')

async function open(wrapper: ReturnType<typeof mountScreen>, label: string) {
	await wrapper.find(`[aria-label="${MARK}Open ${label}"]`).trigger('click')
}

describe('FoldersScreen header', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		vi.unstubAllGlobals()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-009.26
	it('keeps Up, the breadcrumb and the title row in one sticky top; Up opens the level above on All and is disabled at the top', async () => {
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)

		expect(wrapper.find('.folder-level-header .folder-breadcrumb').exists()).toBe(true)
		expect(up(wrapper).attributes('aria-disabled')).toBe('true')
		await open(wrapper, '2024')
		await open(wrapper, 'Iceland')
		await showSuggested(wrapper)
		await up(wrapper).trigger('click')

		expect(crumbs(wrapper)).toEqual(['Photos', '2024'])
		expect(wrapper.find('[aria-pressed="true"]').text()).toContain(`${MARK}All`)
		await up(wrapper).trigger('click')
		expect(crumbs(wrapper)).toEqual(['Photos'])
		expect(up(wrapper).attributes('aria-disabled')).toBe('true')
	})

	// spec: FOLDERS-009.26
	it('goes up from a root to the Library with several roots', async () => {
		const camera = row({ fileId: 30, root: '/Camera', path: '/Camera' })
		const wrapper = mountScreen(fakeList([...ROWS, camera]), ['/Photos', '/Camera'])
		await showAll(wrapper)
		expect(up(wrapper).attributes('aria-disabled')).toBe('true')
		await open(wrapper, '/Photos')
		await up(wrapper).trigger('click')

		expect(crumbs(wrapper)).toEqual([`${MARK}Library`])
	})

	// spec: FOLDERS-009.27
	it('names the level in the title row with Cull this folder, and shows no level card', async () => {
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)
		expect(title(wrapper).text()).toBe(`${MARK}Library`)

		await open(wrapper, '2024')
		expect(title(wrapper).text()).toBe('2024')
		expect(wrapper.findAll('h2, h3').filter((each) => each.text() === '2024')).toHaveLength(1)
		expect(cullLevel(wrapper).text()).toBe(`${MARK}Cull this folder`)
		await cullLevel(wrapper).trigger('click')
		await wrapper.setProps({ includeSubfolders: false })
		await cullLevel(wrapper).trigger('click')

		expect(wrapper.emitted('cull')).toEqual([[{ paths: ['/Photos/2024'], subfolders: true }], [{ paths: ['/Photos/2024'], subfolders: false }]])
	})

	// spec: FOLDERS-009.27
	it('disables Cull this folder on a level whose scope has no photos', async () => {
		const wrapper = mountScreen(fakeList(ROWS), ['/Photos'], null, false)
		await showAll(wrapper)
		await open(wrapper, '2024')
		await open(wrapper, 'Iceland')

		expect(title(wrapper).text()).toBe('Iceland')
		expect(cullLevel(wrapper).attributes('aria-disabled')).toBe('true')
	})

	// spec: FOLDERS-009.25
	it('shortens the breadcrumb from 4 levels on a phone and keeps the switch out of the sticky top', async () => {
		vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)
		await open(wrapper, 'Summer')
		await open(wrapper, 'Brittany')
		expect(crumbs(wrapper)).toEqual(['Photos', 'Summer', 'Brittany'])
		await open(wrapper, 'Coast')

		expect(crumbs(wrapper)).toEqual(['Photos', `${MARK}More levels`, 'Brittany', 'Coast'])
		expect(wrapper.find('.folder-level-header .folder-level-header__subfolders').exists()).toBe(false)
		expect(wrapper.find('.folder-level-header__subfolders').exists()).toBe(true)
	})

	it('keeps the breadcrumb of 4 levels in full and the switch in the sticky top on a desktop', async () => {
		const wrapper = mountScreen(fakeList(ROWS))
		await showAll(wrapper)
		await open(wrapper, 'Summer')
		await open(wrapper, 'Brittany')
		await open(wrapper, 'Coast')

		expect(crumbs(wrapper)).toEqual(['Photos', 'Summer', 'Brittany', 'Coast'])
		expect(wrapper.find('.folder-level-header .folder-level-header__subfolders').exists()).toBe(true)
	})
})
