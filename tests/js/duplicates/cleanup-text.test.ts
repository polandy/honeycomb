// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { GroupResult } from '../../../src/logic/duplicates-cleanup.ts'

import { describe, expect, it } from 'vitest'
import { confirmFacts, confirmLabel, confirmTitle, mergeText, outcomeText, problemText, progressText, removeLabel, reportText } from '../../../src/duplicates/cleanup-text.ts'

const skipped = (outcome: GroupResult['outcome']) => ({ outcome }) as GroupResult

describe('the cleanup words', () => {
	// spec: DUPLICATES-006.10
	it('reports the cleaned groups, copies and bytes, and why groups were skipped', () => {
		expect(reportText({ groups: 38, copies: 41, bytes: 612 * 1024 * 1024, skipped: [skipped('changed'), skipped('changed')], restorable: [] }))
			.toBe('Cleaned 38 groups, 41 copies, 612 MB; 2 groups skipped: changed since the scan')
		expect(reportText({ groups: 1, copies: 1, bytes: 0, skipped: [], restorable: [] })).toBe('Cleaned 1 group, 1 copy, 0 kB')
		expect(reportText({ groups: 0, copies: 0, bytes: 0, skipped: [skipped('mergeFailed'), skipped('failed')], restorable: [] }))
			.toBe('Cleaned 0 groups, 0 copies, 0 kB; 2 groups skipped: its metadata could not be merged, a file could not be moved')
	})

	// spec: DUPLICATES-006.4
	it('lists the counts in the confirmation', () => {
		expect(removeLabel(2)).toBe('Move 2 copies to trash…')
		expect(confirmTitle(1)).toBe('Move 1 copy to the trash bin?')
		expect(confirmLabel(2)).toBe('Move 2 copies to trash')
		expect(confirmFacts(2, 5, 2048).map((fact) => fact.value)).toEqual(['2', '5', '2 kB'])
	})

	it('counts the groups done', () => {
		expect(progressText(3, 24)).toBe('Moving to trash: 3 of 24 groups')
		expect(progressText(0, 1)).toBe('Moving to trash: 0 of 1 group')
	})

	// spec: DUPLICATES-006.4
	it('says what the merge writes into the keeper', () => {
		expect(mergeText({ decision: { flag: 'picked', keepRaw: true, rating: 4, colourLabel: 'red' }, tags: ['A', 'B'] }))
			.toBe('Written to the keeper before anything is trashed: picked; Keep RAW; rating 4 ★ (highest); colour label red; tags A, B.')
		expect(mergeText({ decision: { flag: 'rejected' }, tags: [] })).toBe('Written to the keeper before anything is trashed: rejected.')
		expect(mergeText({ decision: {}, tags: [] })).toBe('Nothing to merge: the keeper already has every rating, flag and tag.')
	})

	it('has words for every problem and none for a cleaned group', () => {
		expect(problemText('protected')).toBe('Removing is switched off by your admin')
		expect(problemText('trashBinOff')).toMatch(/trash bin is off/)
		expect(problemText('unreachable')).toMatch(/could not be reached/)
		expect(problemText('restore')).toMatch(/Could not restore/)
		expect(outcomeText('cleaned')).toBe('')
	})
})
