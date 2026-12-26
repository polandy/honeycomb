// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ScopeStart } from '../../../src/selection-folders/folder-menu.ts'
import type { Candidate, ScanPlace } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ScopeScreen from '../../../src/selection-folders/components/ScopeScreen.vue'
import { logger } from '../../../src/shared/logger.ts'

const SELEKTION: Candidate = { folderId: 11, path: '/Photos/2019/Sardinien/Selektion', name: 'Selektion', photos: 40, kind: 'selection' }
const AUSWAHL: Candidate = { folderId: 12, path: '/Photos/2019/Sardinien/Auswahl', name: 'Auswahl', photos: 8, kind: 'selection' }
const OTHER: Candidate = { folderId: 13, path: '/Photos/2020/Alps/best of', name: 'best of', photos: 5, kind: 'doubtful' }
const TRIP: Candidate = { folderId: 14, path: '/Photos/2020/Trip', name: 'Trip', photos: 12, kind: null }

function mountScope(start: ScopeStart | null, scanned: readonly number[] = [OTHER.folderId]) {
	const api = { candidates: vi.fn(async () => [SELEKTION, AUSWAHL, OTHER]), folder: vi.fn(async () => TRIP), readAhead: vi.fn(async (): Promise<ScanPlace | null> => null) }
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

describe('the line of the reading ahead', () => {
	async function lineOf(readAhead: () => Promise<ScanPlace | null>) {
		const api = { candidates: async () => [SELEKTION], folder: async () => TRIP, readAhead: vi.fn(readAhead) }
		const wrapper = mount(ScopeScreen, { props: { api, listFolders: async () => [], scanned: [] } })
		await flushPromises()
		expect(wrapper.findAll('.scope-screen__row')).toHaveLength(1)
		expect(api.readAhead).toHaveBeenCalledTimes(1)
		return wrapper.find('.scope-screen__ahead')
	}

	// spec: SELFOLDERS-002.34
	it('says how many files are read', async () => {
		expect((await lineOf(async () => ({ done: 12400, total: 50800 }))).text()).toBe('Reading ahead for a faster scan: 12,400 of 50,800 files')
	})

	// spec: SELFOLDERS-002.34
	it('says that it starts soon before the first run', async () => {
		expect((await lineOf(async () => ({ done: 0, total: 0 }))).text()).toBe('Reading ahead for a faster scan starts soon')
	})

	// spec: SELFOLDERS-002.34
	it('is gone once everything is read, and when it cannot be loaded', async () => {
		expect((await lineOf(async () => null)).exists()).toBe(false)
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
		expect((await lineOf(async () => Promise.reject(new Error('offline')))).exists()).toBe(false)
		expect(logged).toHaveBeenCalledTimes(1)
	})
})
