// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { runCounts, runName } from '../../../../src/logic/edit/export-many.ts'

describe('the names of a run', () => {
	// spec: EDIT-008.16
	it('are each photo\'s default, with a counter where the run gave it already, ignoring case', () => {
		expect(runName('IMG_1', true, new Set())).toBe('IMG_1-edited')
		expect(runName('IMG_1', false, new Set(['IMG_1-edited.jpg']))).toBe('IMG_1-export')
		expect(runName('IMG_1', true, new Set(['img_1-EDITED.JPG']))).toBe('IMG_1-edited-2')
	})

	// spec: EDIT-008.16
	it('count on from the names the server gave, past nine', () => {
		const taken = new Set(['a-export.jpg', ...[2, 3, 4, 5, 6, 7, 8, 9].map((count) => `a-export-${count}.jpg`)])

		expect(runName('a', false, taken)).toBe('a-export-10')
	})

	// spec: EDIT-008.16, EDIT-008.18
	it('are never the name of a RAW in the folder', () => {
		expect(runName('IMG_1', true, new Set(['IMG_1-edited-2.jpg']), new Set(['img_1-edited']))).toBe('IMG_1-edited-3')
	})

	// spec: EDIT-008.16
	it('stay within the 250 bytes the server takes', () => {
		const name = runName('x'.repeat(246), true, new Set())

		expect(`${name}.jpg`).toHaveLength(250)
	})
})

describe('the counts of a run', () => {
	// spec: EDIT-008.16
	it.each([
		['before the first photo', { written: [], failed: [], left: [1, 2, 3] }, { done: 0, written: 0, total: 3 }],
		['with a photo of each kind', { written: [1, 2], failed: [3], left: [4] }, { done: 3, written: 2, total: 4 }],
		['of no photo', { written: [], failed: [], left: [] }, { done: 0, written: 0, total: 0 }],
	])('%s', (_what, parts, counts) => {
		expect(runCounts(parts)).toEqual(counts)
	})
})
