// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { button, indices, mountLoupe } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const RESULT_COUNT = 52
/** 52 results, the first 7 in `Day 1` and the rest in `Day 2`. */
const RESULTS = picturesOf(Array.from({ length: RESULT_COUNT }, (_, at) => listingEntry(at + 1, `/Photos/${at < 7 ? 'Day 1' : 'Day 2'}/IMG_${at + 1}.JPG`, { width: 3000, height: 2000 })))
const DONE = { query: 'dolo', running: false }
const card = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => wrapper.find('.loupe-end-card')

/** The loupe over RESULTS at `index`, for a run that is `running` or done. */
const overResults = (index: number, results = DONE) => mountLoupe(index, {}, false, { pictures: RESULTS, results, folderSet: { paths: ['/Photos'], subfolders: true } })

describe('PhotoLoupe over the search results', () => {
	// spec: LOUPE-001.38, SEARCH-003.6
	it('counts results, names the photo\'s folder and offers Show in folder', async () => {
		const { wrapper } = await overResults(6)

		expect(wrapper.find('.loupe-title-row__count').text()).toBe('7 / 52 results')
		expect(wrapper.find('.loupe-title-row__folder').exists()).toBe(false)
		await wrapper.findAll('button').find((each) => each.text() === 'Show in folder')!.trigger('click')
		expect(wrapper.emitted('showInFolder')).toHaveLength(1)
		expect(button(wrapper, 'Back to the results').exists()).toBe(true)
	})

	// spec: SEARCH-003.6
	it('goes on by Right Arrow to the next result in another folder', async () => {
		const { wrapper, root } = await overResults(6)

		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(indices(wrapper)).toEqual([7])
		expect(wrapper.find('.loupe-title-row__name').text()).toBe(RESULTS[7]!.baseName)
	})

	// spec: SEARCH-003.16
	it('ends with the end card of the results, which goes back to them', async () => {
		const { wrapper, root } = await overResults(RESULT_COUNT - 1)

		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).text()).toContain('End of the results. 52 photos for “dolo”.')
		expect(card(wrapper).findAll('button').map((each) => each.text())).toEqual(['Back to the results'])
		await card(wrapper).find('button').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
		expect(wrapper.emitted('nextFolder')).toBeUndefined()
	})

	// spec: LOUPE-001.48
	it('marks the loupe while the card of the results shows, so the info sheet gives way', async () => {
		const { wrapper, root } = await overResults(RESULT_COUNT - 1)
		const marked = () => wrapper.find('.photo-loupe').classes('photo-loupe--ended')
		expect(marked()).toBe(false)

		await root.trigger('keydown', { key: 'ArrowRight' })
		expect(marked()).toBe(true)
		await root.trigger('keydown', { key: 'ArrowLeft' })

		expect(marked()).toBe(false)
	})

	// spec: SEARCH-003.6, SEARCH-003.16
	it('counts the results found so far and says the run still adds matches on the end card while it runs', async () => {
		const { wrapper, root } = await overResults(RESULT_COUNT - 1, { query: 'dolo', running: true })

		expect(wrapper.find('.loupe-title-row__count').text()).toBe('52 / 52 found so far')
		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).text()).toContain('Last match so far. The search is still running; new matches are added here.')
		expect(card(wrapper).findAll('button').map((each) => each.text())).toEqual(['Back to the results'])
	})
})
