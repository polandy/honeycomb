// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { useLoupeOpening } from '../../src/loupe/loupe-opening.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

/** One picture per path, each a JPEG. */
const pictures = (...paths: string[]) => picturesOf(paths.map((path, at) => listingEntry(at + 1, path)))

/** Results in two folders, and an opening over them that records what it reveals. */
function opening() {
	const results = shallowRef<Picture<ListingEntry>[]>(pictures('/Day 1/IMG_1.jpg', '/Day 1/IMG_2.jpg', '/Day 2/IMG_1.jpg'))
	const passing = shallowRef<((picture: Picture<ListingEntry>) => boolean) | null>(null)
	const filtered = () => (passing.value === null ? results.value : results.value.filter(passing.value))
	const revealed: number[] = []
	const flow = useLoupeOpening(async (index) => {
		revealed.push(index)
	}, () => false)
	/** Opens the loupe on the result at the index. */
	const open = (index: number) => flow.openResults(index, { found: () => results.value, filtered })
	return { flow, results, passing, revealed, open }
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

	// spec: SEARCH-003.19
	it('pages only through the results that pass the filters', () => {
		const { flow, passing, open } = opening()
		passing.value = ({ baseName }) => baseName === 'IMG_1'

		open(1)

		expect(flow.shown.value!.pictures.map(({ folder }) => folder)).toEqual(['/Day 1', '/Day 2'])
		expect(flow.shown.value!.index).toBe(1)
		flow.page(0)
		expect(flow.shown.value!.pictures[flow.shown.value!.index]!.folder).toBe('/Day 1')
	})

	// spec: SEARCH-003.19
	it('keeps a result a decision filters out until it is left, and closes to the one that took its place', async () => {
		const { flow, results, passing, revealed, open } = opening()
		passing.value = () => true
		open(1)
		const [first, decided, last] = results.value

		passing.value = (picture) => picture !== decided

		expect(flow.shown.value).toEqual({ pictures: [first, decided, last], index: 1 })
		await flow.close()
		expect(revealed).toEqual([1])
	})

	it('reveals nothing when no result passes the filters any more', async () => {
		const { flow, passing, revealed, open } = opening()
		open(0)
		passing.value = () => false

		await flow.close()

		expect(flow.loupe.value).toBeNull()
		expect(revealed).toEqual([])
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

/** A loupe over the cull's own pictures, emptied after it opened on one. */
async function emptied(keepsEmpty: boolean, passes: (picture: Picture<ListingEntry>) => boolean = () => true) {
	const revealed: number[] = []
	const flow = useLoupeOpening(async (index) => {
		revealed.push(index)
	}, passes, () => keepsEmpty)
	const [photo, other] = pictures('/Day 1/IMG_1.jpg', '/Day 1/IMG_2.jpg')
	flow.loupe.value = { pictures: [photo!], index: 0 }
	flow.loupe.value = { pictures: [], index: 0 }
	await flushPromises()
	return { flow, photo: photo!, other: other!, revealed }
}

describe('useLoupeOpening on an empty view', () => {
	// spec: LOUPE-002.31
	it('stays open where the view keeps an empty loupe', async () => {
		const { flow } = await emptied(true)

		expect(flow.shown.value).toEqual({ pictures: [], index: 0 })
		expect(flow.picture()).toBeNull()
	})

	// spec: LOUPE-002.31
	it('closes elsewhere, revealing no tile', async () => {
		const { flow, revealed } = await emptied(false)

		expect(flow.loupe.value).toBeNull()
		expect(revealed).toEqual([])
	})

	// spec: LOUPE-002.31
	it('closes over the search results, even where the view keeps an empty loupe', async () => {
		const flow = useLoupeOpening(async () => undefined, () => true, () => true)
		const found = shallowRef(pictures('/Day 1/IMG_1.jpg'))
		flow.openResults(0, { found: () => found.value, filtered: () => found.value })

		flow.loupe.value = { pictures: [], index: 0 }
		await flushPromises()

		expect(flow.loupe.value).toBeNull()
		expect(flow.overResults.value).toBe(false)
	})

	// spec: LOUPE-002.31
	it('shows a photo that comes back into the view in place', async () => {
		const { flow, photo } = await emptied(true)

		flow.land({ kind: 'on', picture: photo })

		expect(flow.shown.value).toEqual({ pictures: [photo], index: 0 })
	})

	// spec: LOUPE-002.31
	it('stays empty for a photo the view does not show', async () => {
		const { flow, photo } = await emptied(true, () => false)

		flow.land({ kind: 'on', picture: photo })

		expect(flow.shown.value).toEqual({ pictures: [], index: 0 })
	})

	// spec: LOUPE-002.31
	it('brings the photo of a failed save back and says so in the status line', async () => {
		const { flow, photo } = await emptied(true)
		flow.status.barShown.value = true
		let elsewhere = 0

		flow.notSaved([photo], () => undefined, () => elsewhere++)

		expect(flow.shown.value).toEqual({ pictures: [photo], index: 0 })
		expect(flow.status.line.value).toEqual({ text: 'Not saved: IMG_1', failed: true })
		expect(elsewhere).toBe(0)
	})
})
