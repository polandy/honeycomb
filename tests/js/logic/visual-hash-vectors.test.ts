// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { differenceHash, HASH_COLUMNS, HASH_ROWS } from '../../../src/logic/visual-hash.ts'
import vectors from '../../fixtures/visual-hash/dhash-vectors.json' with { type: 'json' }

/** The RGBA bytes of packed 0xRRGGBB pixels. */
function rgba(rgb: readonly number[]): number[] {
	return rgb.flatMap((pixel) => [(pixel >> 16) & 0xff, (pixel >> 8) & 0xff, pixel & 0xff, 0xff])
}

describe('the dHash vectors shared with the server (ADR 0097)', () => {
	it('are of the hash size', () => {
		expect([vectors.columns, vectors.rows]).toEqual([HASH_COLUMNS, HASH_ROWS])
	})

	// spec: DUPLICATES-001.4
	it.each(vectors.cases)('$name hashes to its stored value', ({ rgb, hash }) => {
		expect(differenceHash(rgba(rgb))).toBe(hash)
	})
})
