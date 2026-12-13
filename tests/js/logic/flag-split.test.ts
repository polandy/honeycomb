// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { flagSplit } from '../../../src/logic/flag-split.ts'

describe('flagSplit', () => {
	// spec: STATS-001.96, BROWSE-003.18
	it('splits rejected, unflagged and picked by their shares in that order, with what stays and the reject rate', () => {
		expect(flagSplit({ rejected: 40, unflagged: 78, picked: 2 })).toEqual({
			parts: [
				{ flag: 'rejected', count: 40, share: 100 * 40 / 120 },
				{ flag: 'unflagged', count: 78, share: 65 },
				{ flag: 'picked', count: 2, share: 100 * 2 / 120 },
			],
			total: 120,
			stays: 80,
			rejectRate: 33,
		})
	})

	// spec: STATS-001.96
	it('gives a kind with no photo no share, and all rejected the whole bar', () => {
		expect(flagSplit({ rejected: 5, unflagged: 0, picked: 0 })).toMatchObject({
			parts: [{ flag: 'rejected', count: 5, share: 100 }, { flag: 'unflagged', count: 0, share: 0 }, { flag: 'picked', count: 0, share: 0 }],
			stays: 0,
			rejectRate: 100,
		})
		expect(flagSplit({ rejected: 0, unflagged: 7, picked: 0 })).toMatchObject({
			parts: [{ flag: 'rejected', share: 0 }, { flag: 'unflagged', share: 100 }, { flag: 'picked', share: 0 }],
			stays: 7,
			rejectRate: 0,
		})
	})

	// spec: STATS-001.96
	it('has no share and no reject rate without a photo', () => {
		expect(flagSplit({ rejected: 0, unflagged: 0, picked: 0 })).toEqual({
			parts: [{ flag: 'rejected', count: 0, share: 0 }, { flag: 'unflagged', count: 0, share: 0 }, { flag: 'picked', count: 0, share: 0 }],
			total: 0,
			stays: 0,
			rejectRate: null,
		})
	})
})
