// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WriteOutcome } from '../../../src/logic/unanswered-fields.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { unansweredFields, WRITE_FAILED, WRITE_UNKNOWN } from '../../../src/logic/unanswered-fields.ts'

const SAVED: WriteOutcome = { stated: {} }
const row = (rating: number, fileId = 1) => ({ fileId, ...UNDECIDED, rating })
const shows = (rating: number, fileId = 1) => new Map([[fileId, { ...UNDECIDED, rating }]])

describe('unansweredFields', () => {
	// spec: XMP-008.28
	it('goes back to the value before both writes once both failed, also a file never decided', () => {
		const fields = unansweredFields()
		fields.sent([row(3)], new Map(), ['rating'])
		fields.sent([row(5)], shows(3), ['rating'])

		expect(fields.answered(shows(5), [row(3)], ['rating'], () => WRITE_FAILED)).toEqual([])
		expect(fields.answered(shows(5), [row(5)], ['rating'], () => WRITE_FAILED)).toEqual([row(0)])
	})

	// spec: XMP-008.28
	it('starts from the shown value again once every write has answered', () => {
		const fields = unansweredFields()
		fields.sent([row(3)], shows(1), ['rating'])
		fields.answered(shows(3), [row(3)], ['rating'], () => SAVED)
		fields.sent([row(4)], shows(2), ['rating'])

		expect(fields.answered(shows(4), [row(4)], ['rating'], () => WRITE_FAILED)).toEqual([row(2)])
	})

	// spec: XMP-008.28
	it('changes nothing shown after a write whose end is not known', () => {
		const fields = unansweredFields()
		fields.sent([row(3)], shows(1), ['rating'])

		expect(fields.answered(shows(3), [row(3)], ['rating'], () => WRITE_UNKNOWN)).toEqual([])
	})

	// spec: XMP-008.28, XMP-003.61
	it('takes each file by its own outcome, a stated value as the last kept', () => {
		const fields = unansweredFields()
		fields.sent([row(3), row(3, 2), row(3, 3)], new Map(), ['rating'])
		const outcomes: Record<number, WriteOutcome> = { 1: { stated: { rating: 5 } }, 2: SAVED, 3: WRITE_FAILED }
		const shown = new Map([...shows(3), ...shows(3, 2), ...shows(4, 3)])

		expect(fields.answered(shown, [row(3), row(3, 2), row(3, 3)], ['rating'], (fileId) => outcomes[fileId]!)).toEqual([row(5), row(4, 3)])
	})
})
