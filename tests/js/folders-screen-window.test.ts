// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../src/logic/folder-row.ts'
import type { ObserveNear } from '../../src/shared/observe-near.ts'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import FoldersScreen from '../../src/components/FoldersScreen.vue'
import { chip, fakeList, names, NOW, showAll, showSuggested } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'
import { row } from './logic/folder-fixtures.ts'

const FOLDERS = 100
const ROWS = Array.from({ length: FOLDERS }, (_, index) => row({ fileId: 1000 + index, path: `/Photos/Day ${String(index).padStart(3, '0')}`, undecided: 10 }))

/** An observer the test drives: `near()` says the sentinel came near, `watched` holds what it watches. */
function fakeObserver() {
	const watched: { target: Element, root: Element | null, onNear: () => void }[] = []
	const stop = vi.fn()
	const observeNear: ObserveNear = (target, root, onNear) => {
		const entry = { target, root, onNear }
		watched.push(entry)
		return () => {
			watched.splice(watched.indexOf(entry), 1)
			stop()
		}
	}
	return { observeNear, watched, stop, near: async () => {
		watched.at(-1)!.onNear()
		await nextTick()
		await nextTick()
	} }
}

function mountWindowed(rows: readonly FolderRow[], observer: ReturnType<typeof fakeObserver>) {
	return mount(FoldersScreen, { props: { folders: fakeList(rows), roots: ['/Photos'], now: () => NOW, includeSubfolders: true, observeNear: observer.observeNear }, attachTo: document.body })
}

describe('FoldersScreen row window', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-007.30
	it('shows the first 40 rows of All, adds 40 each time the end comes near and stops watching at the last row', async () => {
		const observer = fakeObserver()
		const wrapper = mountWindowed(ROWS, observer)
		await showAll(wrapper)
		await nextTick()

		expect(names(wrapper)).toHaveLength(40)
		expect(names(wrapper)[0]).toBe('Day 000')
		expect(observer.watched).toHaveLength(1)
		expect(observer.watched[0]!.root).toBe(wrapper.find('.folders-screen').element)

		await observer.near()
		expect(names(wrapper)).toHaveLength(80)
		await observer.near()
		expect(names(wrapper)).toHaveLength(FOLDERS)
		expect(names(wrapper).at(-1)).toBe('Day 099')
		expect(observer.watched).toHaveLength(0)
	})

	// spec: FOLDERS-007.30
	it('starts Suggested at 40 rows again, keeping the chip counts of every folder', async () => {
		const observer = fakeObserver()
		const wrapper = mountWindowed(ROWS, observer)
		await nextTick()
		await observer.near()
		expect(names(wrapper)).toHaveLength(80)

		await showSuggested(wrapper)
		await nextTick()

		expect(names(wrapper)).toHaveLength(40)
		expect(chip(wrapper, 'Filter', 'Suggested').find('.folder-filters__count').text()).toBe('100')
	})

	// spec: FOLDERS-007.30
	it('starts at 40 rows again when the sort changes', async () => {
		const observer = fakeObserver()
		const wrapper = mountWindowed(ROWS, observer)
		await showSuggested(wrapper)
		await nextTick()
		await observer.near()
		expect(names(wrapper)).toHaveLength(80)

		await wrapper.find('.folder-filters select').setValue('name')
		await nextTick()

		expect(names(wrapper)).toHaveLength(40)
		expect(names(wrapper)[0]).toBe('Day 000')
	})

	// spec: FOLDERS-007.30
	it('shows a short list whole without watching, and an empty one with its empty state', async () => {
		const observer = fakeObserver()
		const short = mountWindowed(ROWS.slice(0, 40), observer)
		await nextTick()
		expect(names(short)).toHaveLength(40)
		expect(observer.watched).toHaveLength(0)
		short.unmount()

		const empty = mountWindowed([], observer)
		await nextTick()
		expect(empty.find('.folders-screen__state').text()).toContain('No folders here.')
		expect(observer.watched).toHaveLength(0)
	})
})
