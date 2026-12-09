// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { useLoupeOpening } from '../../src/loupe/loupe-opening.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

/** One picture per path, each a JPEG. */
const pictures = (...paths: string[]) => picturesOf(paths.map((path, at) => listingEntry(at + 1, path)))

/** Results in two folders, and an opening over them that records what it reveals. */
function opening() {
	const results = shallowRef<Picture<ListingEntry>[]>(pictures('/Day 1/IMG_1.jpg', '/Day 1/IMG_2.jpg', '/Day 2/IMG_1.jpg'))
	const revealed: number[] = []
	const flow = useLoupeOpening(async (index) => {
		revealed.push(index)
	}, () => false)
	/** Opens the loupe on the result at the index. */
	const open = (index: number) => flow.openResults(index, () => results.value)
	return { flow, results, revealed, open }
}

describe('useLoupeOpening over the results', () => {
	// spec: SEARCH-003.6
	it('shows every result, across folders, and none of the cull\'s filter', () => {
		const { flow, results, open } = opening()

		open(1)

		expect(flow.overResults.value).toBe(true)
		expect(flow.shown.value).toEqual({ pictures: results.value, index: 1 })
		flow.page(2)
		expect(flow.shown.value!.pictures[flow.shown.value!.index]!.folder).toBe('/Day 2')
		expect(flow.picture()).toBeNull()
	})

	it('grows with the results while the run appends', () => {
		const { flow, results, open } = opening()
		open(2)

		results.value = [...results.value, ...pictures('/Day 3/IMG_1.jpg')]

		expect(flow.shown.value!.pictures).toHaveLength(4)
		expect(flow.shown.value!.index).toBe(2)
	})

	// spec: SEARCH-003.7
	it('closes back to the tile of the result it shows last', async () => {
		const { flow, revealed, open } = opening()
		open(0)
		flow.page(2)

		await flow.close()

		expect(flow.loupe.value).toBeNull()
		expect(flow.overResults.value).toBe(false)
		expect(revealed).toEqual([2])
	})
})
