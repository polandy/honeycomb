// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { infoLines } from '../../../../src/logic/info-overlay/lines.ts'

const PHOTO = { index: 6, total: 8, edited: false, name: 'IMG_0006.JPG', captureTime: 1_700_000_000, flag: 'unflagged', rating: 0 } as const

/** The lines of PHOTO with `changes`. */
function lines(changes: Partial<Parameters<typeof infoLines>[0]> = {}) {
	return infoLines({ ...PHOTO, ...changes })
}

describe('infoLines', () => {
	// spec: EDIT-009.6
	it('gives the position, state, name, capture time, flag and rating of an unedited photo', () => {
		expect(lines()).toEqual({ position: { index: 6, total: 8 }, edited: false, name: 'IMG_0006.JPG', captureTime: 1_700_000_000, flag: 'unflagged', rating: 0 })
	})

	// spec: EDIT-009.6
	it('marks an edited photo', () => {
		expect(lines({ edited: true }).edited).toBe(true)
	})

	// spec: EDIT-009.6
	it.each(['picked', 'rejected', 'unflagged'] as const)('keeps the flag %s', (flag) => {
		expect(lines({ flag }).flag).toBe(flag)
	})

	// spec: EDIT-009.6
	it.each([0, 5])('keeps %i stars', (rating) => {
		expect(lines({ rating }).rating).toBe(rating)
	})

	// spec: EDIT-009.6
	it('has no capture time where the photo has none', () => {
		expect(lines({ captureTime: null }).captureTime).toBeNull()
	})

	// spec: EDIT-009.6
	it('keeps a two-digit position, 10 of 12', () => {
		expect(lines({ index: 10, total: 12 }).position).toEqual({ index: 10, total: 12 })
	})
})
