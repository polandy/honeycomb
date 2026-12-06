// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { countFolderSet, folderLabel, warmMembers } from '../../../src/logic/cull.ts'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../../src/logic/pairing.ts'
import { PICTURE_CAP } from '../../../src/logic/picture-order.ts'
import { listingEntry } from './listing-entries.ts'

describe('countFolderSet', () => {
	it('pairs with the given pairing settings', () => {
		const entries = [listingEntry(1, '/A/IMG_1.TIF'), listingEntry(2, '/A/IMG_1.CR3'), listingEntry(3, '/A/IMG_2.TIF')]

		expect(countFolderSet([{ entries, truncated: false }], DEFAULT_PAIRING_SETTINGS).pictures).toBe(1)
		expect(countFolderSet([{ entries, truncated: false }], { ...DEFAULT_PAIRING_SETTINGS, renderedExtensions: ['tif'] }).pictures).toBe(2)
	})

	it('counts the pairs and singles of every listing, each file once, and their folders', () => {
		const pair = [listingEntry(1, '/A/IMG_1.JPG'), listingEntry(2, '/A/IMG_1.CR3')]
		const single = listingEntry(3, '/A/B/IMG_2.JPG')

		const count = countFolderSet([{ entries: [...pair, single], truncated: false }, { entries: [single], truncated: false }], DEFAULT_PAIRING_SETTINGS)

		expect(count).toEqual({ entries: [...pair, single], pictures: 2, folders: 2, firstFolder: '/A', truncated: false, omitted: 0, access: { folders: [] } })
	})

	it('has no first folder and nothing over the cap without pictures', () => {
		expect(countFolderSet([{ entries: [], truncated: false }], DEFAULT_PAIRING_SETTINGS)).toEqual({ entries: [], pictures: 0, folders: 0, firstFolder: null, truncated: false, omitted: 0, access: { folders: [] } })
	})

	// spec: XMP-008.12
	it('collects the folders of every listing, each once', () => {
		const team = { path: '/A/Team', permissions: 31 }
		const b = { path: '/B', permissions: 1 }
		const listings = [
			{ entries: [], truncated: false, folders: [team] },
			{ entries: [], truncated: false, folders: [team, b] },
		]

		expect(countFolderSet(listings, DEFAULT_PAIRING_SETTINGS).access).toEqual({ folders: [team, b] })
	})

	// spec: GRID-001.11
	it('reports the pictures the server left out of the truncated listings', () => {
		const listings = [
			{ entries: [listingEntry(1, '/A/X.JPG'), listingEntry(2, '/A/X.NEF')], truncated: true, total: 5 },
			{ entries: [listingEntry(3, '/B/Y.JPG')], truncated: false },
			{ entries: [listingEntry(4, '/C/Z.JPG')], truncated: true, total: 2 },
		]

		const counted = countFolderSet(listings, DEFAULT_PAIRING_SETTINGS)

		expect(counted).toMatchObject({ truncated: true, omitted: 5 - 1 + 2 - 1, pictures: 3, access: { omitted: 5 } })
	})

	// spec: GRID-001.11
	it('cuts folders that are each under the cap but together over it, to the earliest by capture time', () => {
		const folder = (name: string, from: number, count: number) => ({
			entries: Array.from({ length: count }, (_, index) => listingEntry(from + index, `/${name}/IMG_${index}.JPG`, { captureTime: from + index })),
			truncated: false,
			total: count,
		})
		const each = PICTURE_CAP / 2 + 100
		const listings = [folder('A', 1, each), folder('B', 1 + each, each), folder('C', 1 + 2 * each, 50)]

		const counted = countFolderSet(listings, DEFAULT_PAIRING_SETTINGS)

		const over = 2 * each + 50 - PICTURE_CAP
		expect(counted).toMatchObject({ pictures: PICTURE_CAP, truncated: true, omitted: over, access: { omitted: over } })
		expect(counted.entries).toHaveLength(PICTURE_CAP)
		expect(counted.entries.some((entry) => entry.path.startsWith('/C/'))).toBe(false)
		expect(counted.entries.at(-1)?.fileId).toBe(PICTURE_CAP)
	})

	// spec: GRID-001.11
	it('is not truncated when the combined set is exactly the cap', () => {
		const entries = Array.from({ length: PICTURE_CAP }, (_, index) => listingEntry(index + 1, `/A/IMG_${index}.JPG`))

		expect(countFolderSet([{ entries, truncated: false, total: PICTURE_CAP }], DEFAULT_PAIRING_SETTINGS)).toMatchObject({ pictures: PICTURE_CAP, truncated: false, omitted: 0 })
	})

	// spec: GRID-001.11
	it('is not truncated and omits nothing when no listing was cut', () => {
		const counted = countFolderSet([{ entries: [listingEntry(1, '/A/X.JPG')], truncated: false, total: 1 }], DEFAULT_PAIRING_SETTINGS)

		expect(counted).toMatchObject({ truncated: false, omitted: 0 })
	})
})

describe('folderLabel', () => {
	it.each([
		['/P/2026/Day 1', { paths: ['/P/2026'], subfolders: true }, 'Day 1'],
		['/P/2026/Day 1/RAW', { paths: ['/P/2026'], subfolders: true }, 'Day 1/RAW'],
		['/P/2026', { paths: ['/P/2026'], subfolders: true }, '2026'],
		['/P/2026-old/X', { paths: ['/P/2026'], subfolders: true }, 'X'],
		['/P/2026/Day 1', { paths: ['/P/2026/Day 1', '/Q'], subfolders: true }, 'Day 1'],
		['/Q/Day 2', { paths: ['/P', '/Q'], subfolders: false }, 'Day 2'],
	])('names %s in %o as %s', (folder, set, expected) => {
		expect(folderLabel(folder, set)).toBe(expected)
	})
})

describe('warmMembers', () => {
	it('lists the image each picture shows, in order', () => {
		const pictures = pairPictures([listingEntry(1, '/A/X.CR3'), listingEntry(2, '/A/X.JPG'), listingEntry(3, '/A/Y.NEF')], DEFAULT_PAIRING_SETTINGS)

		expect(warmMembers(pictures).map((member) => member.fileId)).toEqual([2, 3])
	})
})
