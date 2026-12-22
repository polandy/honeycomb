// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { emit, subscribe, unsubscribe } from '@nextcloud/event-bus'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import NcAppNavigationItem from '@nextcloud/vue/components/NcAppNavigationItem'
import AppNavigation from '../../../src/components/AppNavigation.vue'
import JobsIndicator from '../../../src/components/JobsIndicator.vue'
import RecentFolderSets from '../../../src/components/RecentFolderSets.vue'
import { NAVIGATION_OPEN_KEY } from '../../../src/folders/navigation-choice.ts'
import { useNavigationItems } from '../../../src/folders/navigation-items.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { fakeStorage } from '../app-cull.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'

const isMobile = ref(true)
vi.mock('@nextcloud/vue/composables/useIsMobile', () => ({ useIsMobile: () => isMobile }))

const MARK = TRANSLATED_MARK
const position = { folderSet: { paths: ['/A', '/B'], subfolders: false }, fileId: 9, decided: 0, total: 40 }
const ITEMS = [{ position, current: false, decided: 0, total: 40 }]

function mountNavigation(items = ITEMS, stored: Record<string, string> = {}, width = 1440, hintYear: number | null = null, user: string | null = null) {
	return mount(AppNavigation, { props: { items, storage: fakeStorage(stored), viewportWidth: () => width, hintYear, user } })
}

/** Records what the navigation is told from now on: true to open, false to close. */
function recordToggles() {
	const toggled = vi.fn()
	subscribe('toggle-navigation', toggled)
	return { opens: () => toggled.mock.calls.map(([event]) => event.open), stop: () => unsubscribe('toggle-navigation', toggled) }
}

enableAutoUnmount(afterEach)

describe('AppNavigation', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		isMobile.value = true
	})

	// spec: DECISIONS-002.8
	it('lists the recent folder sets under Recent and opens one', async () => {
		const wrapper = mountNavigation()

		expect(wrapper.text()).toContain(`${MARK}Recent`)
		expect(wrapper.findComponent(RecentFolderSets).props('items')).toEqual(ITEMS)
		wrapper.findComponent(RecentFolderSets).vm.$emit('open', position)

		expect(wrapper.emitted('openRecent')).toEqual([[position]])
	})

	it('says so while no folder set was culled', () => {
		expect(mountNavigation([]).text()).toContain(`${MARK}Folder sets you cull show here.`)
	})

	it('opens the folder picker and the settings', async () => {
		const wrapper = mountNavigation()
		const button = (name: string) => wrapper.findAll('a, button').find((each) => each.text() === `${MARK}${name}`)!

		await button('Folder').trigger('click')
		await button('Settings').trigger('click')

		expect(wrapper.emitted('chooseFolders')).toEqual([[]])
		expect(wrapper.emitted('openSettings')).toEqual([[]])
	})

	// spec: FOLDERS-007.16
	// spec: APP-001.38
	it('lists Folders, Browse, Cull and the folder picker, and asks for a view by its entry', async () => {
		const wrapper = mountNavigation()
		const entries = wrapper.findAll('.app-navigation-entry__name').map((each) => each.text())
		const button = (name: string) => wrapper.findAll('a, button').find((each) => each.text() === `${MARK}${name}`)!

		expect(entries.slice(0, 4)).toEqual([`${MARK}Folders`, `${MARK}Browse`, `${MARK}Cull`, `${MARK}Folder`])
		await button('Folders').trigger('click')
		await button('Browse').trigger('click')
		await button('Cull').trigger('click')

		expect(wrapper.emitted('openFolders')).toEqual([[]])
		expect(wrapper.emitted('chooseView')).toEqual([['browse'], ['cull']])
		expect(wrapper.emitted('chooseFolders')).toBeUndefined()
	})

	// spec: BROWSE-002.15, BROWSE-002.16
	it('marks the shown view with aria-current and says each entry\'s target', async () => {
		isMobile.value = false
		const wrapper = mountNavigation()
		const current = () => wrapper.findAll('[aria-current="page"]').map((each) => each.find('.app-navigation-entry__name').text())

		expect(current()).toEqual([])
		await wrapper.setProps({ modes: { shown: 'cull', words: { browse: 'switch here', cull: null } } })

		expect(current()).toEqual([`${MARK}Cull`])
		expect(wrapper.findAll('.app-navigation__target').map((each) => each.text())).toEqual(['switch here'])
		expect(wrapper.find('[title*="Browse view (V)"]').attributes('aria-description')).toBe('switch here')
		isMobile.value = true
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.app-navigation__target').exists()).toBe(false)
	})

	// spec: BROWSE-006.13
	it('keeps the entries\' link target out of the address', async () => {
		const wrapper = mountNavigation()
		const button = (name: string) => wrapper.findAll('a, button').find((each) => each.text() === `${MARK}${name}`)!
		const prevented: boolean[] = []

		for (const name of ['Folders', 'Browse', 'Cull', 'Folder', 'Settings']) {
			const click = new MouseEvent('click', { bubbles: true, cancelable: true })
			button(name).element.dispatchEvent(click)
			prevented.push(click.defaultPrevented)
		}

		expect(prevented).toEqual([true, true, true, true, true])
		expect(wrapper.emitted('chooseView')).toEqual([['browse'], ['cull']])
	})

	// spec: STATS-001.40, XMP-009.13, SELFOLDERS-001.1
	it('links the pages of their own from one list, Statistics after Similarity, Selection folders after Orphaned sidecars', () => {
		const links = mountNavigation().findAll('a[href]:not([href="#"])').map((link) => ({ name: link.text(), href: link.attributes('href') }))

		expect(links).toEqual(useNavigationItems().map(({ name, href }) => ({ name, href })))
		expect(links.map((link) => link.name)).toEqual([`${MARK}Similarity`, `${MARK}Duplicates`, `${MARK}Statistics`, `${MARK}Orphaned sidecars`, `${MARK}Selection folders`])
	})

	// spec: APP-001.25
	it('marks the entry of the page shown, none on the cull page', () => {
		const active = (page: 'statistics' | null) => mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage(), page } })
			.findAllComponents(NcAppNavigationItem).filter((item) => item.props('active')).map((item) => item.props('name'))

		expect(active('statistics')).toEqual([`${MARK}Statistics`])
		expect(active(null)).toEqual([])
	})

	// spec: STATS-001.26
	it('shows the year-in-review hint after the Recent caption and list', () => {
		const wrapper = mountNavigation(ITEMS, {}, 1440, 2026)
		const html = wrapper.html()

		expect(html.indexOf('app-navigation__hint')).toBeGreaterThan(html.indexOf('app-navigation__recent'))
		expect(html.indexOf('app-navigation__recent')).toBeGreaterThan(html.indexOf('Recent'))
	})

	// spec: STATS-001.26
	it('shows the year-in-review hint with a link to the page while a year is due', () => {
		const wrapper = mountNavigation(ITEMS, {}, 1440, 2026)

		expect(wrapper.find('.app-navigation__hint').text()).toContain(`${MARK}Your 2026 in honeycomb`)
		expect(wrapper.find('.app-navigation__hint a').attributes('href')).toBe(useNavigationItems().find((item) => item.page === 'statistics')!.href)
		expect(mountNavigation().find('.app-navigation__hint').exists()).toBe(false)
	})

	// spec: STATS-001.26
	it('closes the hint with its close button', async () => {
		const wrapper = mountNavigation(ITEMS, {}, 1440, 2026)

		await wrapper.find('.app-navigation__hint button').trigger('click')

		expect(wrapper.emitted('closeHint')).toEqual([[]])
	})

	// spec: DECISIONS-002.12
	it.each([true, false])('closes the navigation after a tap on a narrow screen only (narrow: %s)', async (narrow) => {
		isMobile.value = narrow
		const wrapper = mountNavigation()
		const toggles = recordToggles()
		const button = (name: string) => wrapper.findAll('a, button').find((each) => each.text() === `${MARK}${name}`)!

		wrapper.findComponent(RecentFolderSets).vm.$emit('open', position)
		await button('Folder').trigger('click')
		await button('Browse').trigger('click')
		await button('Settings').trigger('click')
		toggles.stop()

		expect(toggles.opens()).toEqual(narrow ? [false, false, false, false] : [])
	})

	// spec: APP-001.7
	it.each([[1440, true], [1279, false]])('starts open from 1280 px on while the user made no choice (%i px: %s)', (width, open) => {
		isMobile.value = false
		const toggles = recordToggles()
		const stored: Record<string, string> = {}

		mountNavigation(ITEMS, stored, width)
		toggles.stop()

		expect(toggles.opens()).toEqual([open])
		expect(stored).toEqual({})
	})

	// spec: APP-001.7
	it('reads the width of the browser window by default', () => {
		isMobile.value = false
		vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280)
		const toggles = recordToggles()

		mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage() } })
		toggles.stop()

		expect(toggles.opens()).toEqual([true])
	})

	// spec: APP-001.7
	it('leaves the navigation to Nextcloud on a narrow screen', () => {
		const toggles = recordToggles()

		mountNavigation(ITEMS, { [NAVIGATION_OPEN_KEY]: 'true' })
		toggles.stop()

		expect(toggles.opens()).toEqual([])
	})

	// spec: APP-001.8
	it('remembers the choice made with the toggle and starts with it next time', () => {
		isMobile.value = false
		const stored: Record<string, string> = {}
		const wrapper = mountNavigation(ITEMS, stored, 1440)

		emit('navigation-toggled', { open: true })
		expect(stored).toEqual({})
		emit('navigation-toggled', { open: false })
		expect(stored).toEqual({ [NAVIGATION_OPEN_KEY]: 'false' })
		wrapper.unmount()

		const toggles = recordToggles()
		mountNavigation(ITEMS, { [NAVIGATION_OPEN_KEY]: 'true' }, 1024)
		toggles.stop()
		expect(toggles.opens()).toEqual([true])
	})

	// spec: APP-001.8
	it('keeps the choice per user and starts from the browser\'s older one until the user makes one', () => {
		isMobile.value = false
		const stored: Record<string, string> = { [NAVIGATION_OPEN_KEY]: 'false' }
		const toggles = recordToggles()
		const alice = mountNavigation(ITEMS, stored, 1440, null, 'alice')

		emit('navigation-toggled', { open: true })
		alice.unmount()
		mountNavigation(ITEMS, stored, 1440, null, 'bob')
		toggles.stop()

		expect(stored).toEqual({ [NAVIGATION_OPEN_KEY]: 'false', [`${NAVIGATION_OPEN_KEY}.alice`]: 'true' })
		expect(toggles.opens()).toEqual([false, false])
	})

	// spec: APP-001.8
	it('remembers no choice made on a narrow screen and starts over when the screen widens', () => {
		isMobile.value = false
		const stored: Record<string, string> = {}
		mountNavigation(ITEMS, stored, 1100)
		const toggles = recordToggles()

		isMobile.value = true
		emit('navigation-toggled', { open: false })
		emit('navigation-toggled', { open: true })
		isMobile.value = false
		emit('navigation-toggled', { open: true })
		toggles.stop()

		expect(stored).toEqual({})
		expect(toggles.opens()).toEqual([false])
	})

	it('stops listening once it is gone', () => {
		isMobile.value = false
		const stored: Record<string, string> = {}
		mountNavigation(ITEMS, stored).unmount()

		emit('navigation-toggled', { open: false })

		expect(stored).toEqual({})
	})

	// spec: APP-001.4
	it('renders no text that bypasses the catalogue but the toggle, which @nextcloud/vue translates', () => {
		expect(untranslatedText(mountNavigation().element)).toEqual(['Open navigation', 'Open navigation'])
	})

	// spec: SERIES-004.34
	it('opens a page shown inside the app without leaving it', async () => {
		const wrapper = mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage(), inAppPages: ['similarity'] } })
		const similarity = wrapper.findAllComponents(NcAppNavigationItem).find((item) => item.props('name') === `${MARK}Similarity`)!

		expect(similarity.props('href')).toBeNull()
		await similarity.find('a').trigger('click')

		expect(wrapper.emitted('openPage')).toEqual([['similarity']])
		expect(wrapper.findAll('a[href]:not([href="#"])').map((link) => link.text())).toEqual([`${MARK}Duplicates`, `${MARK}Statistics`, `${MARK}Orphaned sidecars`, `${MARK}Selection folders`])
	})

	// spec: XMP-009.19
	it('opens Orphaned sidecars in the app when the app lists it as an in-app page', async () => {
		const wrapper = mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage(), inAppPages: ['orphaned-sidecars'] } })
		const orphaned = wrapper.findAllComponents(NcAppNavigationItem).find((item) => item.props('name') === `${MARK}Orphaned sidecars`)!

		expect(orphaned.props('href')).toBeNull()
		await orphaned.find('a').trigger('click')

		expect(wrapper.emitted('openPage')).toEqual([['orphaned-sidecars']])
	})

	// spec: APP-001.32, APP-001.33
	it('shows the background jobs above Settings and opens the view of a job', async () => {
		const jobs = useJobs()
		jobs.register({ kind: 'similarity', row: () => ({ title: 'Similarity', status: 'running', done: 1, total: 4, detail: '' }), stop: vi.fn(), dismiss: vi.fn() })
		isMobile.value = false
		const wrapper = mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage(), jobs } })
		const indicator = wrapper.findComponent(JobsIndicator)

		expect(indicator.props('narrow')).toBe(false)
		expect(wrapper.find('.app-navigation__footer').html().indexOf('data-jobs-trigger')).toBeLessThan(wrapper.find('.app-navigation__footer').html().indexOf(`${MARK}Settings`))
		indicator.vm.$emit('open', 'similarity')
		expect(wrapper.emitted('openPage')).toEqual([['similarity']])
		isMobile.value = true
		await wrapper.vm.$nextTick()
		expect(indicator.props('narrow')).toBe(true)
	})

	// spec: APP-001.33
	it('marks the toggle while a job runs, and not once it ended', async () => {
		const status = ref<'running' | 'done'>('running')
		const jobs = useJobs()
		jobs.register({ kind: 'similarity', row: () => ({ title: 'Similarity', status: status.value, done: 1, total: 4, detail: '' }), stop: vi.fn(), dismiss: vi.fn() })
		const wrapper = mount(AppNavigation, { props: { items: ITEMS, storage: fakeStorage(), jobs } })

		expect(wrapper.find('.app-navigation--jobs-running').exists()).toBe(true)
		status.value = 'done'
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.app-navigation--jobs-running').exists()).toBe(false)
	})

	/** Puts the page's root element with the given version on the page. */
	function pageVersion(version: string | null) {
		document.body.replaceChildren()
		const root = document.createElement('div')
		root.setAttribute('data-version', version ?? '')
		document.body.append(root)
	}

	// spec: APP-001.41
	it('shows the installed version below Settings with its accessible name', () => {
		pageVersion('0.15.10')
		const wrapper = mountNavigation()

		const line = wrapper.find('.app-navigation__version button')
		expect(line.text()).toBe('honeycomb 0.15.10')
		expect(line.attributes('aria-label')).toBe(`${MARK}About honeycomb 0.15.10`)
	})

	// spec: APP-001.41
	it('shows no version line while the page names no version', () => {
		pageVersion(null)

		expect(mountNavigation().find('.app-navigation__version').exists()).toBe(false)
	})

	// spec: APP-001.41
	it('opens the settings at About and closes the navigation on a narrow screen', async () => {
		pageVersion('0.15.0')
		const toggles = recordToggles()
		const wrapper = mountNavigation()

		await wrapper.find('.app-navigation__version button').trigger('click')

		expect(wrapper.emitted('openSettings')).toEqual([['about']])
		expect(toggles.opens().at(-1)).toBe(false)
		toggles.stop()
	})
})
