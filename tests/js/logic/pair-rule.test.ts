// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { isFolderPair } from '../../../src/logic/folder-pairs.ts'
import { isPairRulePreview, keptPath, suggestedSide } from '../../../src/logic/pair-rule.ts'
import { pair, side } from '../folder-pairs-fixtures.ts'

const PREVIEW = { groups: 3, follow: 1, decide: 1, check: 1, reasons: { 'flags-disagree': 1, 'other-larger': 1 }, merge: { ratings: 1, tagSets: 1, flags: 0, labels: 0, keepRaw: 0 } }

describe('the pair rule', () => {
	// spec: DUPLICATES-007.10
	it('reads a preview with its counts, reasons and merge, and refuses a malformed one', () => {
		expect(isPairRulePreview(PREVIEW)).toBe(true)
		expect(isPairRulePreview({ ...PREVIEW, reasons: [] })).toBe(true)
		expect(isPairRulePreview({ ...PREVIEW, follow: -1 })).toBe(false)
		expect(isPairRulePreview({ ...PREVIEW, reasons: { 'flags-disagree': '1' } })).toBe(false)
		expect(isPairRulePreview({ ...PREVIEW, merge: { ...PREVIEW.merge, keepRaw: undefined } })).toBe(false)
		expect(isPairRulePreview(null)).toBe(false)
	})

	// spec: DUPLICATES-007.7
	it('reads a pair with a rule and its kept side, and refuses an unknown side', () => {
		expect(isFolderPair(pair('1', { state: 'rule', keep: 'b' }))).toBe(true)
		expect(isFolderPair(pair('1', { keep: 'c' as never }))).toBe(false)
		expect(isFolderPair({ ...pair('1'), keep: undefined })).toBe(false)
	})

	// spec: DUPLICATES-007.11
	it('suggests side a only when its kind ranks first', () => {
		expect(suggestedSide(pair('1'))).toBe('a')
		expect(suggestedSide(pair('1', { a: side(1, 'x/2020-01', 'trip'), b: side(2, 'y/2020-02', 'trip') }))).toBeNull()
		expect(suggestedSide(pair('1', { a: side(1, 'x', 'other'), b: side(2, 'y', 'import') }))).toBe('a')
	})

	it('names the path of the kept side, none for decide per group', () => {
		const one = pair('1')
		expect(keptPath(one, 'a')).toBe(one.a.path)
		expect(keptPath(one, 'b')).toBe(one.b.path)
		expect(keptPath(one, null)).toBeNull()
	})
})
