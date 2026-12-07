// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { describe, expect, it } from 'vitest'
import { folderSetName, listingStepText } from '../../src/folders/recent-text.ts'

describe('folderSetName', () => {
	it.each<[FolderSet, string]>([
		[{ paths: ['/Photos/2026'], subfolders: false }, '2026'],
		[{ paths: ['/Photos/A & B'], subfolders: true }, 'A & B + subfolders'],
		[{ paths: [''], subfolders: false }, 'Home'],
		[{ paths: ['/A', '/B'], subfolders: false }, '2 folders'],
		[{ paths: ['/A', '/B', '/C'], subfolders: true }, '3 folders + subfolders'],
	])('names %o "%s"', (set, name) => {
		expect(folderSetName(set)).toBe(name)
	})
})

describe('listingStepText', () => {
	// spec: LISTING-003.30
	it('names the step with the folders listed of all, plural by the total', () => {
		expect(listingStepText(0, 1)).toBe('Listing photos: 0 of 1 folder…')
		expect(listingStepText(2, 12)).toBe('Listing photos: 2 of 12 folders…')
		expect(listingStepText(1000, 1200)).toBe('Listing photos: 1,000 of 1,200 folders…')
	})
})
