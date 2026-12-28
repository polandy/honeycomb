// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Folder } from '../../../src/api/index.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FolderPicker from '../../../src/components/FolderPicker.vue'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { logger } from '../../../src/shared/logger.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const MARK = TRANSLATED_MARK
const folder = (name: string): Folder => ({ name, path: `/${name}`, hasSubfolders: false, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })

interface Call { path: string, signal: AbortSignal | undefined, answer: (entries: ListingEntry[]) => void, fail: () => void }

async function mountPicker() {
	const calls: Call[] = []
	const listEntries = (path: string, _subfolders: boolean, _excluded?: readonly string[], options?: { signal?: AbortSignal }) => new Promise<{ entries: ListingEntry[], truncated: boolean }>((resolve, reject) => {
		calls.push({ path, signal: options?.signal, answer: (entries) => resolve({ entries, truncated: false }), fail: () => reject(new Error(path)) })
	})
	const wrapper = mount(FolderPicker, {
		props: { current: null, listFolders: () => Promise.resolve([folder('Trip'), folder('Home')]), listEntries },
		global: { stubs: { NcDialog: DialogStub } },
	})
	await flushPromises()
	const tick = async (name: string) => {
		await wrapper.findAll('[role="treeitem"]').find((option) => option.text().includes(name))!.trigger('click')
	}
	const status = () => wrapper.find('[aria-live="polite"]').text().replaceAll(MARK, '')
	const confirm = () => wrapper.findAll('button').at(-1)!
	return { wrapper, calls, tick, status, confirm }
}

/** `count` pictures, one folder, a different file id each. */
const photos = (count: number): ListingEntry[] => Array.from({ length: count }, (_, index) => listingEntry(index + 1, `/Trip/IMG_${index}.JPG`))

describe('FolderPicker status line', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		vi.restoreAllMocks()
	})

	// spec: LISTING-003.25
	it('says it is counting while the listing is out, then the count', async () => {
		const picker = await mountPicker()

		await picker.tick('Trip')

		expect(picker.status()).toBe('Counting photos…')
		expect(picker.confirm().attributes('aria-disabled')).toBe('true')
		picker.calls[0]!.answer(photos(12_000))
		await flushPromises()
		expect(picker.status()).toBe('12,000 photos in 1 folder')
		expect(picker.confirm().attributes('aria-disabled')).toBeUndefined()
	})

	// spec: LISTING-003.25
	it('aborts the request of a count a later tick replaced', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')
		await picker.tick('Home')

		expect(picker.calls.map((call) => [call.path, call.signal?.aborted])).toEqual([['/Trip', true], ['/Home', false], ['/Trip', false]])
	})

	// spec: LISTING-003.25
	it('offers to try again after a failed count and counts again', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')
		picker.calls[0]!.fail()
		await flushPromises()

		expect(picker.wrapper.find('.folder-picker__status').text()).toContain('Could not count the photos.')
		const retry = picker.wrapper.findAll('button').find((button) => button.text() === `${MARK}Try again`)!
		await retry.trigger('click')

		expect(picker.status()).toBe('Counting photos…')
		picker.calls[1]!.answer(photos(2))
		await flushPromises()
		expect(picker.status()).toBe('2 photos in 1 folder')
		expect(picker.wrapper.text()).not.toContain('Could not count the photos.')
		expect(picker.wrapper.findAll('button').some((button) => button.text() === `${MARK}Try again`)).toBe(false)
	})

	// spec: LISTING-003.25
	it('aborts the pending count on a retry', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')
		picker.calls[0]!.fail()
		await flushPromises()
		await picker.wrapper.findAll('button').find((button) => button.text() === `${MARK}Try again`)!.trigger('click')

		expect(picker.calls.map((call) => call.signal?.aborted)).toEqual([true, false])
	})

	// spec: LISTING-003.25
	it('aborts the pending count on a pairing change', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')
		await picker.wrapper.setProps({ pairing: { ...DEFAULT_PAIRING_SETTINGS, rawExtensions: ['nef'] } })

		expect(picker.calls.map((call) => call.signal?.aborted)).toEqual([true, false])
	})

	// spec: LISTING-003.25
	it('aborts the pending count when the last folder is unticked', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')
		await picker.tick('Trip')

		expect(picker.calls.map((call) => call.signal?.aborted)).toEqual([true])
		expect(picker.status()).toBe('Tick one or more folders.')
	})

	// spec: LISTING-003.25
	it('aborts the pending count when the picker closes, without logging an error', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const picker = await mountPicker()
		await picker.tick('Trip')
		picker.wrapper.unmount()
		picker.calls[0]!.fail()
		await flushPromises()

		expect(picker.calls.map((call) => call.signal?.aborted)).toEqual([true])
		expect(error).not.toHaveBeenCalled()
	})
})
