// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SidecarStep } from '../../../src/logic/sidecar-pass.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { failureOf, passOf, stepResult } from '../../../src/logic/sidecar-pass.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'

const PICTURE = pictureOf(listingEntry(1, '/P/A.JPG'))
const OTHER = pictureOf(listingEntry(2, '/P/B.JPG'))
const KIDS = { added: ['Kids'], removed: [] }

const exposed = (exposure: number): EditWrite => ({ settings: { values: { exposure }, grayscale: false, crop: null }, size: { width: 6000, height: 4000 }, source: { kind: 'rendered' }, orientation: 1 })
const step = (rest: Partial<SidecarStep>): SidecarStep => ({ pictures: [PICTURE], decisionOf: null, tags: null, ...rest })
const editStep = (exposure: number) => step({ settingsOf: () => exposed(exposure) })

describe('passOf with an edit', () => {
	it('writes an edit alone as nothing but an edit', () => {
		expect(passOf([editStep(1)]).editOf(PICTURE)).toEqual({ edit: exposed(1) })
	})

	// spec: XMP-003.58
	it('keeps the edit when a decision, a tag change and an orientation join it, in any order', () => {
		const steps = [editStep(1), step({ decisionOf: () => ({ ...UNDECIDED, rating: 4 }), fields: ['rating'] }), step({ tags: KIDS }), step({ orientationOf: () => 6 })]
		const all = { decision: { rating: 4 }, tags: KIDS, orientation: 6, edit: exposed(1) }

		expect(passOf(steps).editOf(PICTURE)).toEqual(all)
		expect(passOf(steps.toReversed()).editOf(PICTURE)).toEqual(all)
	})

	it.each([
		['a decision', step({ decisionOf: () => UNDECIDED, fields: ['rating'] }), { decision: { rating: 0 } }],
		['a tag change', step({ tags: KIDS }), { tags: KIDS }],
		['an orientation', step({ orientationOf: () => 6 }), { orientation: 6 }],
	])('joins an edit and %s without inventing another field', (_name, other, written) => {
		expect(passOf([editStep(1), other]).editOf(PICTURE)).toEqual({ ...written, edit: exposed(1) })
		expect(passOf([other]).editOf(PICTURE)).toEqual(written)
	})

	// spec: XMP-003.58
	it('writes the later of two edits of one picture, each picture its own', () => {
		const pass = passOf([editStep(1), step({ pictures: [OTHER], settingsOf: () => exposed(3) }), editStep(2)])

		expect(pass.pictures).toEqual([PICTURE, OTHER])
		expect(pass.editOf(PICTURE)).toEqual({ edit: exposed(2) })
		expect(pass.editOf(OTHER)).toEqual({ edit: exposed(3) })
	})

	it('asks for the edit once each time it is read', () => {
		let asked = 0
		const pass = passOf([step({ settingsOf: () => {
			asked += 1
			return exposed(1)
		} })])

		expect(pass.editOf(PICTURE)).toEqual({ edit: exposed(1) })
		expect(asked).toBe(1)
	})

	it('changes nothing for a picture that is not in the pass', () => {
		expect(passOf([editStep(1)]).editOf(OTHER)).toEqual({ tags: { added: [], removed: [] } })
	})
})

describe('failureOf with an edit', () => {
	it('keeps the decision fields for a retry and no edit', () => {
		const failure = { path: '/P/A.JPG.xmp', picture: PICTURE, reason: 'locked' as const }

		expect(failureOf(failure, { edit: exposed(1) })).toEqual(failure)
		expect(failureOf(failure, { edit: exposed(1), decision: { rating: 4 } })).toEqual({ ...failure, fields: ['rating'] })
	})
})

describe('passOf with an undo', () => {
	const rated = (rating: number) => () => ({ ...UNDECIDED, rating })
	const decide = (rating: number) => step({ decisionOf: rated(rating), fields: ['rating'] })
	const undo = (from: number, to: number) => step({ decisionOf: rated(to), fields: ['rating'], undoes: rated(from) })
	const edit = (...steps: SidecarStep[]) => passOf(steps).editOf(PICTURE)

	// spec: XMP-003.61
	it('expects in the sidecar what the first undone step wrote, unless a decision follows', () => {
		expect(edit(undo(3, 0))).toEqual({ decision: { rating: 0 }, expected: { rating: 3 } })
		expect(edit(undo(4, 3), undo(3, 0))).toEqual({ decision: { rating: 0 }, expected: { rating: 4 } })
		expect(edit(undo(3, 0), decide(2))).toEqual({ decision: { rating: 2 } })
		expect(edit(undo(3, 0), decide(2), undo(2, 0))).toEqual({ decision: { rating: 0 }, expected: { rating: 3 } })
	})

	// spec: XMP-003.61
	it('expects the value it goes back to when the undone step was never written', () => {
		expect(edit(decide(3), undo(3, 0))).toEqual({ decision: { rating: 0 }, expected: { rating: 0 } })
	})

	// spec: XMP-003.61
	it('guards each field on its own and a decision not at all', () => {
		const label = step({ decisionOf: rated(0), fields: ['colourLabel'] })

		expect(edit(undo(3, 0), label)).toEqual({ decision: { rating: 0, colourLabel: null }, expected: { rating: 3 } })
		expect(edit(decide(2))).toEqual({ decision: { rating: 2 } })
	})
})

describe('a field changed elsewhere', () => {
	const failure = { path: '/P/A.JPG.xmp', picture: PICTURE, reason: 'changedElsewhere' as const, stated: { rating: 5 } }

	// spec: XMP-003.61
	it('fails the steps that wrote the field, not those beside them', () => {
		const written = (rest: Partial<SidecarStep>) => stepResult(step(rest), [failure]).written

		expect(written({ decisionOf: () => UNDECIDED, fields: ['rating'] })).toBe(0)
		expect(written({ decisionOf: () => UNDECIDED })).toBe(0)
		expect(written({ decisionOf: () => UNDECIDED, fields: ['colourLabel'] })).toBe(1)
		expect(written({ tags: KIDS })).toBe(1)
	})
})
