// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { pictureResolver } from '../../../src/selection-folders/tag-pictures.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const entry = (fileId: number, path: string): ListingEntry => listingEntry(fileId, path)

describe('pictureResolver', () => {
	const listings: Record<string, ListingEntry[]> = {
		'/Library/a': [entry(10, '/Library/a/IMG_1.jpg'), entry(11, '/Library/a/IMG_1.dng'), entry(12, '/Library/a/IMG_2.jpg')],
		'/Selection': [entry(1, '/Selection/016-IMG_1.jpg')],
	}
	const asked: string[] = []
	const resolve = pictureResolver(async (path) => {
		asked.push(path)
		return listings[path] ?? []
	}, () => DEFAULT_PAIRING_SETTINGS)

	// spec: SELFOLDERS-004.2
	it('finds the picture of each target in a fresh listing of its folder, once per folder', async () => {
		const found = await resolve([
			{ folderId: 100, fileId: 10, path: '/Library/a/IMG_1.jpg', tags: ['t'] },
			{ folderId: 100, fileId: 12, path: '/Library/a/IMG_2.jpg', tags: ['t'] },
			{ folderId: 100, fileId: 1, path: '/Selection/016-IMG_1.jpg', tags: ['t'] },
		])

		expect(asked).toEqual(['/Library/a', '/Selection'])
		expect([...found.keys()].sort((a, b) => a - b)).toEqual([1, 10, 12])
		expect(found.get(10)?.raw?.fileId).toBe(11)
		expect(found.get(10)?.rendered?.fileId).toBe(10)
	})

	// spec: SELFOLDERS-004.9
	it('leaves out a target its folder no longer lists, and a target at the root', async () => {
		const found = await resolve([{ folderId: 100, fileId: 99, path: '/Library/a/GONE.jpg', tags: ['t'] }, { folderId: 100, fileId: 98, path: '/ROOT.jpg', tags: ['t'] }])

		expect(found.size).toBe(0)
		expect(asked.at(-1)).toBe('/')
	})
})
