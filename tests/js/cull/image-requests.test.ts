// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { WarmOptions } from '../../../src/shared/preview-warmer.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { imageRequests } from '../../../src/cull/image-requests.ts'
import { BACKGROUND_LOADS_IN_FLIGHT, IMAGE_LOADS_IN_FLIGHT, WARM_LOADS_IN_FLIGHT } from '../../../src/logic/image-tiers.ts'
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
		}, (url) => work.begin(url, undefined), BACKGROUND_LOADS_IN_FLIGHT + 1)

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

	// spec: GRID-001.31
	it('lets the long warm-up requests hold only their share, so the hashes and tiles keep the other requests', async () => {
		const started: string[] = []
		const work = pending(started)
		let warmOptions: WarmOptions = {}
		const requests = imageRequests({
			hashImage: (member: ListingEntry) => work.begin(`hash ${member.fileId}`, 'hash'),
			measureImage: (member: ListingEntry) => work.begin(`measure ${member.fileId}`, { sharpness: 1 } as never),
			warmPreviews: async (_fileIds, options) => {
				warmOptions = options
			},
		}, (url) => work.begin(url, undefined), BACKGROUND_LOADS_IN_FLIGHT)

		await requests.warmPreviews([1], {})
		for (let warm = 0; warm < BACKGROUND_LOADS_IN_FLIGHT; warm++) {
			void warmOptions.slot!(() => work.begin(`warm ${warm}`, 'warmed'))
		}
		for (let hash = 1; hash <= BACKGROUND_LOADS_IN_FLIGHT; hash++) {
			void requests.hashImage(listingEntry(hash, `/P/${hash}.jpg`))
		}
		for (let tile = 0; tile < IMAGE_LOADS_IN_FLIGHT; tile++) {
			requests.loads.enqueue(`tile ${tile}`, 0, () => undefined)
		}

		const warms = Array.from({ length: WARM_LOADS_IN_FLIGHT }, (_, index) => `warm ${index}`)
		const hashes = Array.from({ length: BACKGROUND_LOADS_IN_FLIGHT - WARM_LOADS_IN_FLIGHT }, (_, index) => `hash ${index + 1}`)
		const tiles = Array.from({ length: IMAGE_LOADS_IN_FLIGHT - BACKGROUND_LOADS_IN_FLIGHT }, (_, index) => `tile ${index}`)
		expect(started).toEqual([...warms, ...hashes, ...tiles])
		expect(WARM_LOADS_IN_FLIGHT).toBeLessThan(BACKGROUND_LOADS_IN_FLIGHT)
	})

	// spec: GRID-001.31
	it('asks for a slot only for as many hashes and measures as workers, so a waiting one leaves it to the tiles', async () => {
		const started: string[] = []
		const work = pending(started)
		const requests = imageRequests({
			hashImage: (member: ListingEntry) => work.begin(`hash ${member.fileId}`, 'hash'),
			measureImage: (member: ListingEntry) => work.begin(`measure ${member.fileId}`, { sharpness: 1 } as never),
			warmPreviews: async () => undefined,
		}, (url) => work.begin(url, undefined), 1)

		const hashes = [1, 2].map((fileId) => requests.hashImage(listingEntry(fileId, `/P/${fileId}.jpg`)))
		const measured = requests.measureImage(listingEntry(9, '/P/9.jpg'))
		expect(started).toEqual(['hash 1'])
		for (let tile = 0; tile < IMAGE_LOADS_IN_FLIGHT; tile++) {
			requests.loads.enqueue(`tile ${tile}`, 0, () => undefined)
		}
		const tiles = Array.from({ length: IMAGE_LOADS_IN_FLIGHT - 1 }, (_, index) => `tile ${index}`)
		expect(started).toEqual(['hash 1', ...tiles])

		// The hash settles first, then every tile.
		for (let settled = 0; settled <= IMAGE_LOADS_IN_FLIGHT; settled++) {
			work.finishOldest()
			await flushPromises()
		}
		await expect(hashes[0]).resolves.toBe('hash')
		expect(started).toEqual(['hash 1', ...tiles, `tile ${tiles.length}`, 'hash 2'])

		work.finishAll()
		await flushPromises()
		await expect(hashes[1]).resolves.toBe('hash')
		expect(started.at(-1)).toBe('measure 9')
		work.finishAll()
		await expect(measured).resolves.toEqual({ sharpness: 1 })
	})
})
