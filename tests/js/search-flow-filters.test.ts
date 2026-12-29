// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchMatch } from '../../src/api/search.ts'
import type { Decision } from '../../src/logic/decision.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { shallowReactive } from 'vue'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_FILTERS, filterPictures } from '../../src/logic/picture-filter.ts'
import { useSearch } from '../../src/search/search-flow.ts'
import { listingEntry } from './logic/listing-entries.ts'

/** Four found photos, IMG_1 to IMG_4. */
const FOUND: SearchMatch[] = [1, 2, 3, 4].map((id) => ({ root: '/Photos', folder: '/Photos/Day 1', name: `IMG_${id}`, permissions: 31, files: [listingEntry(id, `/Photos/Day 1/IMG_${id}.jpg`)] }))

/** A finished search that found FOUND, whose decisions the test sets by base name. */
async function finished() {
	const decisions = shallowReactive(new Map<string, Partial<Decision>>())
	const flow = useSearch({
		tree: () => [],
		selected: () => null,
		openFolder: () => undefined,
		roots: () => ['/Photos'],
		scanning: () => false,
		announce: () => undefined,
		schedule: () => () => undefined,
		narrow: (found, filters) => filterPictures(found, ({ baseName }) => ({ ...UNDECIDED, ...decisions.get(baseName) }), () => [], filters),
		fetchPage: async () => ({ matches: FOUND, scanned: 4, folder: '/Photos/Day 1', nextCursor: null, unreadable: [] }),
	})
	/** Types the text and presses Enter. */
	const run = async (text: string) => {
		flow.setText(text)
		flow.submit()
		await flushPromises()
	}
	await run('img')
	const names = () => flow.filtered.value.map(({ baseName }) => baseName)
	return { flow, decisions, run, names }
}

describe('useSearch with filters over its photo results', () => {
	it('shows every found photo while no filter is set, rejected ones too', async () => {
		const { flow, decisions, names } = await finished()
		decisions.set('IMG_2', { flag: 'rejected' })

		expect(names()).toEqual(['IMG_1', 'IMG_2', 'IMG_3', 'IMG_4'])
		expect(flow.filterChoice.activeFilters.value).toBe(0)
	})

	it('narrows the photos by the flags and by the filter bar, and keeps every found photo for the counts', async () => {
		const { flow, decisions, names } = await finished()
		decisions.set('IMG_2', { flag: 'rejected' })
		decisions.set('IMG_3', { flag: 'rejected', rating: 3 })

		flow.filterChoice.setFlags(new Set(['rejected']))
		expect(names()).toEqual(['IMG_2', 'IMG_3'])

		flow.filterChoice.filters.value = { ...flow.filterChoice.filters.value, rating: 3 }
		expect(names()).toEqual(['IMG_3'])
		expect(flow.filterChoice.activeFilters.value).toBe(2)
		expect(flow.pictures.value).toHaveLength(4)
	})

	it('selects only among the photos that pass', async () => {
		const { flow, decisions } = await finished()
		decisions.set('IMG_4', { flag: 'picked' })
		flow.filterChoice.setFlags(new Set(['picked']))

		flow.selection.selectAll()

		expect(flow.selection.selected.value.map(({ baseName }) => baseName)).toEqual(['IMG_4'])
	})

	it('keeps the filters for a refined query and starts a search after a close without them', async () => {
		const { flow, run } = await finished()
		const picked = { ...DEFAULT_FILTERS, flags: new Set(['picked' as const]) }
		flow.filterChoice.filters.value = picked

		await run('img_')
		expect(flow.filterChoice.filters.value).toEqual(picked)

		flow.clear()
		expect(flow.filterChoice.activeFilters.value).toBe(0)
		await run('img')
		expect(flow.filtered.value).toHaveLength(4)
	})

	it('drops the filters when the field is emptied', async () => {
		const { flow } = await finished()
		flow.filterChoice.setFlags(new Set(['picked']))

		flow.setText('')

		expect(flow.filterChoice.activeFilters.value).toBe(0)
	})
})
