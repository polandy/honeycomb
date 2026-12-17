// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { continueRawsText, keepRawNotSavedText, rawBadgeText, rawsLeftOutText, rawsLineText, rawsSkippedText, removeRawsOfText } from '../../../src/trash/raws-text.ts'

const MB = 1024 * 1024

describe('raws texts', () => {
	// spec: FOLDERS-007.35, DELETE-006.1
	it('counts the RAWs of a row and of the card in singular and plural', () => {
		expect(rawBadgeText(1, MB)).toBe('RAW 1 · 1 MB')
		expect(rawsLineText(1, MB, 1)).toBe('1 RAW · 1 MB in 1 folder')
		expect(rawsLineText(1200, 0, 12)).toBe('1,200 RAWs · 0 kB in 12 folders')
	})

	// spec: DELETE-006.7, DELETE-006.8
	it('names the buttons and why a folder is left out', () => {
		expect([removeRawsOfText(1), removeRawsOfText(0), continueRawsText(1), continueRawsText(3)]).toEqual(['Remove RAWs of 1 photo', 'Remove RAWs of 0 photos', 'Continue: 1 RAW', 'Continue: 3 RAWs'])
		expect([rawsLeftOutText('shared'), rawsLeftOutText('readOnly'), rawsLeftOutText('unchecked')]).toEqual(['shared', 'read-only', 'not chosen'])
	})

	// spec: DELETE-006.8, DELETE-006.11
	it('says what a failed toggle or a skipped seed leaves', () => {
		expect(keepRawNotSavedText(true)).toBe('Could not save Keep RAW; the RAW is still to decide.')
		expect(keepRawNotSavedText(false)).toBe('Could not save; the photo keeps its RAW.')
		expect(rawsSkippedText(2)).toBe('2 photos kept their RAW: they changed or their JPEG sidecar could not be written.')
	})
})
