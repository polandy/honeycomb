// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { XmpCacheRow } from '../../../src/logic/xmp-cache.ts'

import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { useCachedEdits } from '../../../src/edit/cached-edits.ts'
import { photo } from './edit-fakes.ts'

const row = (fileId: number, edit: string | null): XmpCacheRow => ({ fileId, kind: 'sidecar', etag: 'e', reader: 4, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit, tags: null })
const BRIGHT = JSON.stringify({ 'crs:Exposure2012': '+1.00' })
/** The left half of the stored photo. */
const LEFT_HALF = JSON.stringify({ 'crs:CropAngle': '0', 'crs:CropBottom': '1', 'crs:CropLeft': '0', 'crs:CropRight': '0.5', 'crs:CropTop': '0', 'crs:HasCrop': 'True' })

function cachedOf(rows: XmpCacheRow[]) {
	const held = shallowRef(new Map(rows.map((each) => [each.fileId, each])))
	const orientation = shallowRef(1)
	let looked = 0
	const statedOf = useCachedEdits({ rows: () => held.value, current: (picture) => {
		looked += 1
		return picture
	}, orientationOf: () => orientation.value })
	return { statedOf, held, orientation, looks: () => looked }
}

describe('the edits the XMP cache states', () => {
	// spec: EDIT-001.16
	it('are read for the listed size and kept while nothing changes', () => {
		const { statedOf } = cachedOf([row(101, BRIGHT)])
		const picture = photo(1)

		const stated = statedOf(picture)

		expect(stated).toMatchObject({ text: BRIGHT, edit: { size: { width: 600, height: 400 }, orientation: 1, settings: { crop: null } } })
		expect(stated!.edit!.settings!.values.exposure).toBe(1)
		expect(statedOf(picture)).toBe(stated)
	})

	// spec: EDIT-007.7
	it('follow a row that changed, and are gone with it', () => {
		const { statedOf, held } = cachedOf([row(101, BRIGHT)])
		statedOf(photo(1))

		held.value = new Map([[101, row(101, JSON.stringify({ 'crs:Exposure2012': '-2.00' }))]])
		expect(statedOf(photo(1))!.edit!.settings!.values.exposure).toBe(-2)
		held.value = new Map([[101, row(101, null)]])
		expect(statedOf(photo(1))).toBeNull()
	})

	// spec: EDIT-005.7
	it('have their crop on the photo as it is shown', () => {
		const { statedOf, orientation } = cachedOf([row(101, LEFT_HALF)])
		expect(statedOf(photo(1))!.edit!.settings!.crop).toMatchObject({ cx: -150, cy: 0, w: 300, h: 400 })

		orientation.value = 6
		expect(statedOf(photo(1))!.edit).toMatchObject({ orientation: 6, settings: { crop: { cx: 0, cy: -150, w: 400, h: 300 } } })
	})

	it('are stated but not read without a listed size or from a text that is no edit', () => {
		const noSize: Partial<ListingEntry> = { width: null, height: null }
		expect(cachedOf([row(101, BRIGHT)]).statedOf(photo(1, noSize))).toMatchObject({ text: BRIGHT, edit: null })
		expect(cachedOf([row(101, '[]')]).statedOf(photo(1))).toMatchObject({ text: '[]', edit: null })
	})

	// spec: EDIT-007.9
	it('cost no look at a photo\'s sidecars while no row has an edit', () => {
		const { statedOf, held, looks } = cachedOf([row(101, null)])
		expect([statedOf(photo(1)), looks()]).toEqual([null, 0])

		held.value = new Map([[101, row(101, BRIGHT)]])
		expect(statedOf(photo(2))).toBeNull()
		expect(looks()).toBe(1)
	})
})
