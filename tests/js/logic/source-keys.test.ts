// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { folderSource, immichSource } from '../../../src/logic/opened-source.ts'
import { immichHiddenKeys, protectedHiddenKeys, unofferedKeys } from '../../../src/logic/source-keys.ts'

describe('unofferedKeys', () => {
	it('leaves out no key of a folder source', () => {
		expect(unofferedKeys(folderSource({ paths: ['/P'], subfolders: true }).capabilities)).toEqual(new Set())
	})

	// spec: IMMICH-002.17
	// spec: DOWNLOAD-001.13
	it('leaves out the keys of series, tags, delete, move, Keep RAW, download and rotate where the source does not offer them', () => {
		expect(unofferedKeys(immichSource('andy-phone').capabilities)).toEqual(new Set(['series-jump', 'compare', 'pick-rest', 'tag', 'delete', 'review-rejects', 'move', 'keep-raw', 'download', 'rotate-left', 'rotate-right']))
	})
})

describe('immichHiddenKeys', () => {
	// spec: IMMICH-003.25, BROWSE-003.5, MOVE-006.26
	it('leaves out what Immich does not offer, the keys of a toolbar and filter bar the Immich screen does not have and the folder steps', () => {
		expect(immichHiddenKeys()).toEqual(new Set([...unofferedKeys(immichSource('andy-phone').capabilities), 'header', 'filter-bar', 'filters-off', 'search', 'previous-folder', 'next-folder', 'done-next-folder', 'toggle-view', 'copy']))
	})
})

describe('protectedHiddenKeys', () => {
	// spec: DELETE-002.37, MOVE-004.31
	it('leaves out the keys of delete, the reject review and move', () => {
		expect(protectedHiddenKeys()).toEqual(new Set(['delete', 'review-rejects', 'move']))
	})
})
