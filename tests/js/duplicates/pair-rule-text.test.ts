// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { pairStateText } from '../../../src/duplicates/folder-pairs-text.ts'
import { checkCauseText, decideCauseText, folderName, keepText, mergeTotalsText, previewFiguresText } from '../../../src/duplicates/pair-rule-text.ts'
import { pair } from '../folder-pairs-fixtures.ts'

const MERGE = { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 }

describe('the words of the pair rule', () => {
	// spec: DUPLICATES-007.11
	it('names a side by its folder\'s own name', () => {
		expect(folderName('Photos/2020/2020-08 Gardasee')).toBe('2020-08 Gardasee')
		expect(folderName('Photos')).toBe('Photos')
		expect(keepText('Photos/Backup')).toBe('Keep the copies in Backup')
	})

	// spec: DUPLICATES-007.7
	it('says the state of a pair with a rule by the folder it keeps', () => {
		expect(pairStateText(pair('1', { state: 'rule', keep: 'a' }))).toBe('Rule: keep 2020-08 Gardasee')
		expect(pairStateText(pair('1', { state: 'rule', keep: 'b' }))).toBe('Rule: keep Camera')
		expect(pairStateText(pair('1'))).toBe('No rule yet')
	})

	// spec: DUPLICATES-007.10
	it('counts the preview, its causes and the merge', () => {
		expect(previewFiguresText({ groups: 412, follow: 398, decide: 10, check: 4, reasons: {}, merge: MERGE })).toBe('398 follow the rule · 10 decide · 4 check')
		expect(decideCauseText()).toBe('Needs a decision: flags disagree, burst frames or nothing tells the copies apart.')
		expect(checkCauseText()).toBe('Check: the other copy is larger or has a RAW, has no capture time, or the keeper lies in another folder.')
		expect(mergeTotalsText(MERGE)).toBe('The merge writes into the keepers: nothing.')
		expect(mergeTotalsText({ ratings: 37, tagSets: 12, flags: 5, labels: 1, keepRaw: 2 })).toBe('The merge writes into the keepers: 37 ratings, 12 tag sets, 5 flags, 1 colour label, 2 Keep RAW.')
		expect(mergeTotalsText({ ...MERGE, ratings: 1, tagSets: 1 })).toBe('The merge writes into the keepers: 1 rating, 1 tag set.')
	})
})
