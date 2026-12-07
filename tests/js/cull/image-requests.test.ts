// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { WarmOptions } from '../../../src/shared/preview-warmer.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { imageRequests } from '../../../src/cull/image-requests.ts'
import { BACKGROUND_LOADS_IN_FLIGHT, IMAGE_LOADS_IN_FLIGHT } from '../../../src/logic/image-tiers.ts'
import { listingEntry } from '../logic/listing-entries.ts'

/** Work the test settles by hand, each start recorded in `started`. */
function pending(started: string[]) {
	const settle: (() => void)[] = []
	const begin = <T>(name: string, value: T) => new Promise<T>((resolve) => {
		started.push(name)
		settle.push(() => resolve(value))
	})
	return { begin, finishOldest: () => settle.shift()!(), finishAll: () => settle.splice(0).forEach((finish) => finish()) }
}

describe('imageRequests', () => {
	// spec: GRID-001.31
	it('runs the hashes, measures and warm-up requests behind the tiles, within the background share', async () => {
		const started: string[] = []
		const work = pending(started)
		let warmOptions: WarmOptions = {}
		const requests = imageRequests({
			hashImage: (member: ListingEntry) => work.begin(`hash ${member.fileId}`, 'hash'),
			measureImage: (member: ListingEntry) => work.begin(`measure ${member.fileId}`, { sharpness: 1 } as never),
			warmPreviews: async (_fileIds, options) => {
				warmOptions = options
			},
		}, (url) => work.begin(url, undefined))

		await requests.warmPreviews([1], {})
		const hashes = Array.from({ length: BACKGROUND_LOADS_IN_FLIGHT }, (_, index) => requests.hashImage(listingEntry(index + 1, `/P/${index}.jpg`)))
		void requests.measureImage(listingEntry(9, '/P/9.jpg'))
		const warmed = warmOptions.slot!(() => work.begin('warm', 'warmed'))
		for (let tile = 0; tile < IMAGE_LOADS_IN_FLIGHT; tile++) {
			requests.loads.enqueue(`tile ${tile}`, 0, () => undefined)
		}

		const background = Array.from({ length: BACKGROUND_LOADS_IN_FLIGHT }, (_, index) => `hash ${index + 1}`)
		const tiles = Array.from({ length: IMAGE_LOADS_IN_FLIGHT - BACKGROUND_LOADS_IN_FLIGHT }, (_, index) => `tile ${index}`)
		expect(started).toEqual([...background, ...tiles])

		work.finishOldest()
		await flushPromises()
		await expect(hashes[0]).resolves.toBe('hash')
		expect(started.at(-1)).toBe(`tile ${tiles.length}`)

		for (let settled = 0; settled < IMAGE_LOADS_IN_FLIGHT; settled++) {
			work.finishOldest()
			await flushPromises()
		}
		expect(started.slice(-2)).toEqual(['measure 9', 'warm'])
		work.finishAll()
		await expect(warmed).resolves.toBe('warmed')
	})
})
