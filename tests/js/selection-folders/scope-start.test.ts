// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ScopeStart } from '../../../src/selection-folders/folder-menu.ts'
import type { Candidate } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ScopeScreen from '../../../src/selection-folders/components/ScopeScreen.vue'

const SELEKTION: Candidate = { folderId: 11, path: '/Photos/2019/Sardinien/Selektion', name: 'Selektion', photos: 40, kind: 'selection' }
const AUSWAHL: Candidate = { folderId: 12, path: '/Photos/2019/Sardinien/Auswahl', name: 'Auswahl', photos: 8, kind: 'selection' }
const OTHER: Candidate = { folderId: 13, path: '/Photos/2020/Alps/best of', name: 'best of', photos: 5, kind: 'doubtful' }
const TRIP: Candidate = { folderId: 14, path: '/Photos/2020/Trip', name: 'Trip', photos: 12, kind: null }

function mountScope(start: ScopeStart | null, scanned: readonly number[] = [OTHER.folderId]) {
	const api = { candidates: vi.fn(async () => [SELEKTION, AUSWAHL, OTHER]), folder: vi.fn(async () => TRIP) }
	const wrapper = mount(ScopeScreen, { props: { api, listFolders: async () => [], scanned, start }, attachTo: document.body })
	return { api, wrapper }
}

/** The paths of the ticked rows. */
function ticked(wrapper: ReturnType<typeof mountScope>['wrapper']): string[] {
	return wrapper.findAll('.scope-screen__row').filter((each) => (each.find('input').element as HTMLInputElement).checked).map((each) => each.attributes('data-folder')!)
}

afterEach(() => {
	document.body.replaceChildren()
})

describe('the scope screen started from a folder menu', () => {
	// spec: SELFOLDERS-001.13
	it('ticks only the chosen candidate and focuses *Scan 1 folder*', async () => {
		const { wrapper } = mountScope({ path: SELEKTION.path, mode: 'only' })
		await flushPromises()

		expect(ticked(wrapper)).toEqual([SELEKTION.path])
		expect(document.activeElement?.textContent?.trim()).toBe('Scan 1 folder')
		expect(document.activeElement?.classList.contains('scope-screen__scan--ringed')).toBe(true)
	})

	// spec: SELFOLDERS-001.13
	it('drops the focus ring when the scan button loses the focus', async () => {
		mountScope({ path: SELEKTION.path, mode: 'only' })
		await flushPromises()
		const scan = document.activeElement as HTMLElement

		scan.blur()
		await flushPromises()

		expect(scan.classList.contains('scope-screen__scan--ringed')).toBe(false)
	})

	// spec: SELFOLDERS-001.13
	it('adds a folder that is no candidate, ticked alone', async () => {
		const { api, wrapper } = mountScope({ path: TRIP.path, mode: 'only' })
		await flushPromises()

		expect(api.folder).toHaveBeenCalledWith(TRIP.path)
		expect(ticked(wrapper)).toEqual([TRIP.path])
		expect(document.activeElement?.textContent?.trim()).toBe('Scan 1 folder')
	})

	// spec: SELFOLDERS-001.13
	it('shows the candidates inside, nothing ticked, the filter set to the folder\'s path', async () => {
		const { wrapper } = mountScope({ path: '/Photos/2019/Sardinien', mode: 'inside' })
		await flushPromises()

		expect(ticked(wrapper)).toEqual([])
		expect((wrapper.find('.scope-screen__filter input').element as HTMLInputElement).value).toBe('/Photos/2019/Sardinien')
		expect(wrapper.findAll('.scope-screen__row').map((each) => each.attributes('data-folder'))).toEqual([AUSWAHL.path, SELEKTION.path])
	})

	// spec: SELFOLDERS-001.13
	it('keeps the folders of the last scan ticked without a start', async () => {
		const { wrapper } = mountScope(null)
		await flushPromises()

		expect(ticked(wrapper)).toEqual([OTHER.path])
	})

	// spec: SELFOLDERS-001.14
	it('ticks only a start that arrives after the candidates were read, and says placed again', async () => {
		const { wrapper } = mountScope(null)
		await flushPromises()

		await wrapper.setProps({ start: { path: TRIP.path, mode: 'only' } })
		await flushPromises()

		expect(ticked(wrapper)).toEqual([TRIP.path])
		expect(document.activeElement?.textContent?.trim()).toBe('Scan 1 folder')
		expect(wrapper.emitted('placed')).toHaveLength(2)
	})
})
