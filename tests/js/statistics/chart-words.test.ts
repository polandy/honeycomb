// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { sparseTicks } from '../../../src/statistics/chart-words.ts'

describe('the chart ticks', () => {
	// spec: STATS-001.63
	it.each([
		['day', 'month', true],
		['day', 'week', false],
		['month', 'year', false],
		['year', 'all', false],
	] as const)('labels %s bars of a %s sparsely: %s', (unit, kind, sparse) => {
		expect(sparseTicks(unit, kind)).toBe(sparse)
	})
})
