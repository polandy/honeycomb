// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderStepOptions } from '../../src/browse/folder-step.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { stepFolder } from '../../src/browse/folder-step.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

const OLD = [pictureOf(listingEntry(1, '/Photos/A/1.jpg'))]
const NEW = [2, 3, 4].map((fileId) => pictureOf(listingEntry(fileId, `/Photos/B/${fileId}.jpg`)))

/** A step over a page whose view becomes `after` once the step opens a folder. */
function stepping(opened: boolean, after: readonly Picture<ListingEntry>[], loupeIndex: number | null) {
	let view: readonly Picture<ListingEntry>[] = OLD
	const directions: number[] = []
	const loupe = shallowRef(loupeIndex === null ? null : { pictures: OLD, index: loupeIndex })
	const options: FolderStepOptions = {
		step: async (direction) => {
			directions.push(direction)
			view = opened ? after : view
			return opened
		},
		loupe,
		view: () => view,
	}
	return { step: (direction: 1 | -1) => stepFolder(options, direction), loupe, directions }
}

describe('stepFolder', () => {
	// spec: BROWSE-003.2, BROWSE-003.5
	it('lands an open loupe on the next folder\'s first photo and the previous folder\'s last', async () => {
		const next = stepping(true, NEW, 0)
		await next.step(1)
		expect(next.loupe.value).toEqual({ pictures: NEW, index: 0 })

		const previous = stepping(true, NEW, 0)
		await previous.step(-1)
		expect(previous.loupe.value).toEqual({ pictures: NEW, index: 2 })
		expect(previous.directions).toEqual([-1])
	})

	// spec: BROWSE-003.5
	it('keeps the grid without opening a loupe', async () => {
		const grid = stepping(true, NEW, null)
		await grid.step(1)
		expect(grid.loupe.value).toBeNull()
	})

	// spec: BROWSE-003.6
	it('leaves the loupe as it is when there is no folder to step to', async () => {
		const end = stepping(false, NEW, 0)
		await end.step(1)
		expect(end.loupe.value).toEqual({ pictures: OLD, index: 0 })
	})

	// spec: LOUPE-002.31
	it('keeps an open loupe on a folder whose view is empty, going either way', async () => {
		for (const direction of [1, -1] as const) {
			const empty = stepping(true, [], 0)
			await empty.step(direction)
			expect(empty.loupe.value).toEqual({ pictures: [], index: 0 })
		}
	})
})
