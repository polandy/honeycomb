// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderSet } from '../../../src/logic/folder-set.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import BrowsePane from '../../../src/components/BrowsePane.vue'
import { useBrowseTree } from '../../../src/browse/browse-tree-flow.ts'
import { row } from '../logic/folder-fixtures.ts'

enableAutoUnmount(afterEach)

/** The pane over /Photos/2026 with A and B (or `rows`), B open, and a button outside it that opened the drawer. */
function mountPane(rows = [row({ fileId: 1, path: '/Photos/2026/A', photos: 120 }), row({ fileId: 2, path: '/Photos/2026/B', photos: 80 })]) {
	const folderSet = shallowRef<FolderSet | null>({ paths: ['/Photos/2026/B'], subfolders: false })
	const opened: FolderSet[] = []
	const flow = useBrowseTree({
		roots: () => ['/Photos'],
		rows: () => rows,
		read: () => 'read',
		folderSet: () => folderSet.value,
		pageView: () => 'browse',
		setPageView: () => {},
		openSet: async (set) => {
			opened.push(set)
			folderSet.value = set
			return true
		},
		announce: () => {},
		flush: async () => {},
		scanning: () => false,
		showFolders: () => {},
		ready: () => true,
		toast: () => {},
		stored: () => Promise.resolve(null),
		focusOf: () => null,
		pictures: () => [],
		reveal: () => Promise.resolve(),
		openLoupeAt: () => {},
		closeLoupe: () => {},
		folderMode: () => ({ kind: 'same-folder' }),
		openSections: () => Promise.resolve(true),
		opening: () => false,
	})
	const opener = document.createElement('button')
	document.body.append(opener)
	opener.focus()
	const wrapper = mount(BrowsePane, { props: { flow }, attachTo: document.body })
	return { wrapper, flow, opened, opener }
}

type Pane = ReturnType<typeof mountPane>['wrapper']

const drawer = (wrapper: Pane) => wrapper.find('[role="dialog"]')
const drawerItem = (wrapper: Pane, name: string) => drawer(wrapper).findAll('[role="treeitem"]').find((each) => each.find('.browse-tree__name').text() === name)!

/** Opens the drawer and lets it take the focus. */
async function openDrawer(flow: ReturnType<typeof mountPane>['flow']) {
	flow.openDrawer()
	await nextTick()
	await nextTick()
}

describe('BrowsePane drawer', () => {
	afterEach(() => {
		document.body.replaceChildren()
		vi.unstubAllGlobals()
	})

	// spec: BROWSE-001.6, BROWSE-001.7
	it('opens the tree as a modal dialog over a scrim, the focus on the open folder, the page locked', async () => {
		const { wrapper, flow } = mountPane()
		expect(drawer(wrapper).exists()).toBe(false)

		await openDrawer(flow)

		expect(drawer(wrapper).attributes()).toMatchObject({ 'aria-modal': 'true', 'aria-label': 'Folders' })
		expect(wrapper.find('.browse-pane__scrim').exists()).toBe(true)
		expect(document.activeElement).toBe(drawerItem(wrapper, 'B').element)
		expect(document.documentElement.style.overflow).toBe('hidden')
	})

	// spec: BROWSE-001.6
	it('closes on choosing a folder, opens it and returns the focus and the scroll', async () => {
		const { wrapper, flow, opened, opener } = mountPane()
		await openDrawer(flow)
		let pageInert: boolean | null = null
		opener.addEventListener('focus', () => (pageInert = wrapper.find('.browse-pane__main').attributes('inert') !== undefined))

		await drawerItem(wrapper, 'A').trigger('click')
		await nextTick()

		expect(opened).toEqual([{ paths: ['/Photos/2026/A'], subfolders: false }])
		expect(drawer(wrapper).exists()).toBe(false)
		expect(document.activeElement).toBe(opener)
		expect(pageInert, 'the page takes focus again only once it is no longer inert').toBe(false)
		expect(document.documentElement.style.overflow).toBe('')
	})

	// spec: BROWSE-001.6
	it('focuses the drawer itself while the tree has no folder', async () => {
		const { wrapper, flow } = mountPane([])

		await openDrawer(flow)

		expect(document.activeElement).toBe(drawer(wrapper).element)
	})

	// spec: BROWSE-001.6
	it('returns the focus to the folder button of a grid that rendered anew on the chosen folder', async () => {
		const { wrapper, flow, opener } = mountPane()
		opener.className = 'grid-toolbar__folder-button'
		await openDrawer(flow)
		opener.remove()

		await drawerItem(wrapper, 'A').trigger('click')
		await nextTick()
		const successor = document.createElement('button')
		successor.className = 'grid-toolbar__folder-button'
		wrapper.find('.browse-pane__main').element.append(successor)
		await Promise.resolve()

		expect(document.activeElement).toBe(successor)
	})

	// spec: BROWSE-001.6
	it('closes by Esc in the tree without a change, the Esc kept from the page', async () => {
		const { wrapper, flow, opened, opener } = mountPane()
		await openDrawer(flow)
		let reached = false
		const onWindow = () => (reached = true)
		window.addEventListener('keydown', onWindow)

		await drawerItem(wrapper, 'B').trigger('keydown', { key: 'Escape' })
		window.removeEventListener('keydown', onWindow)

		expect(drawer(wrapper).exists()).toBe(false)
		expect(opened).toEqual([])
		expect(reached).toBe(false)
		expect(document.activeElement).toBe(opener)
	})

	// spec: BROWSE-001.7
	it('closes by the scrim and by Hide folder tree without a change, the sidebar left as it was', async () => {
		const { wrapper, flow, opened } = mountPane()
		await openDrawer(flow)
		await wrapper.find('.browse-pane__scrim').trigger('click')
		expect(drawer(wrapper).exists()).toBe(false)

		await openDrawer(flow)
		await drawer(wrapper).find('.browse-tree__hide').trigger('click')

		expect(drawer(wrapper).exists()).toBe(false)
		expect(flow.shown.value).toBe(true)
		expect(opened).toEqual([])
	})

	// spec: BROWSE-001.6
	it('closes when the page grows to 1,000 px, freeing the page and focusing the open folder beside the grid', async () => {
		const wide = { matches: false, listeners: new Set<() => void>(), addEventListener(_type: string, listener: () => void) {
			this.listeners.add(listener)
		}, removeEventListener(_type: string, listener: () => void) {
			this.listeners.delete(listener)
		} }
		vi.stubGlobal('matchMedia', () => wide)
		const { wrapper, flow, opened } = mountPane()
		await openDrawer(flow)

		wide.matches = true
		wide.listeners.forEach((listener) => listener())
		await nextTick()
		await nextTick()

		expect(flow.drawerOpen.value).toBe(false)
		expect(drawer(wrapper).exists()).toBe(false)
		expect(wrapper.find('.browse-pane__main').attributes('inert')).toBeUndefined()
		expect(document.documentElement.style.overflow).toBe('')
		expect(document.activeElement).toBe(wrapper.find('.browse-tree:not(.browse-tree--drawer) [role="treeitem"][tabindex="0"]').element)
		expect(opened).toEqual([])
	})
})
