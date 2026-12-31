// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import { settleStatusFit, STATUS_FITS } from '../../../src/logic/loupe-status-fit.ts'

/** A measure that overflows at every fit whose index is below `fits`, recording what it was asked. */
function overflowBelow(fits: number, asked: string[] = []) {
	return async (fit: (typeof STATUS_FITS)[number]) => {
		asked.push(fit)
		return STATUS_FITS.indexOf(fit) < fits
	}
}

describe('the drop order of the loupe status line', () => {
	it('drops the words first, then the flags to icons, then the save state to its icon, then the total of the place', () => {
		expect(STATUS_FITS).toEqual(['words', 'icons', 'saveIcon', 'shortPlace'])
	})

	// spec: LOUPE-001.40
	it('keeps the words when they fit, asking once', async () => {
		const asked: string[] = []
		expect(await settleStatusFit(overflowBelow(0, asked))).toBe('words')
		expect(asked).toEqual(['words'])
	})

	// spec: LOUPE-001.40
	it('falls back to the flag icons when the words overflow', async () => {
		const asked: string[] = []
		expect(await settleStatusFit(overflowBelow(1, asked))).toBe('icons')
		expect(asked).toEqual(['words', 'icons'])
	})

	// spec: LOUPE-001.40
	it('falls back to the save icon when the icons still overflow', async () => {
		expect(await settleStatusFit(overflowBelow(2))).toBe('saveIcon')
	})

	// spec: LOUPE-001.40
	it('stops at the short place when nothing fits, never asking past it', async () => {
		const asked: string[] = []
		expect(await settleStatusFit(overflowBelow(4, asked))).toBe('shortPlace')
		expect(asked).toEqual(['words', 'icons', 'saveIcon', 'shortPlace'])
	})
})
