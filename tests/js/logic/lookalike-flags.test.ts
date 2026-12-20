// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { changesNaming, flagStep, pickRestStep, pictureFlag, reversed, stepItems, toggledFlag } from '../../../src/logic/lookalike-flags.ts'
import { stepText } from '../../../src/loupe/lookalike-group-text.ts'

const UNFLAGGED = { flag: 'unflagged', keepRaw: false } as const
const REJECTED = { flag: 'rejected', keepRaw: false } as const
const PICKED_KEPT = { flag: 'picked', keepRaw: true } as const
const target = (fileId: number, locked = false) => ({ fileId, name: `IMG_${fileId}.JPG`, members: [fileId, fileId + 1], locked })

describe('pictureFlag', () => {
	// spec: LOUPE-005.18
	it('reads a picture as its members\' latest row, the first member on a tie, unflagged without one', () => {
		expect(pictureFlag([1, 2], [])).toEqual(UNFLAGGED)
		expect(pictureFlag([1, 2], [{ fileId: 2, flag: 'rejected', keepRaw: true, updatedAt: 5 }, { fileId: 1, flag: 'picked', keepRaw: false, updatedAt: 4 }])).toEqual({ flag: 'rejected', keepRaw: true })
		expect(pictureFlag([1, 2], [{ fileId: 2, flag: 'rejected', keepRaw: false, updatedAt: 5 }, { fileId: 1, flag: 'picked', keepRaw: false, updatedAt: 5 }])).toEqual({ flag: 'picked', keepRaw: false })
		expect(pictureFlag([1], [{ fileId: 9, flag: 'rejected', keepRaw: false, updatedAt: 5 }])).toEqual(UNFLAGGED)
	})
})

describe('toggledFlag', () => {
	// spec: LOUPE-005.13
	it('sets the pressed flag, and unflags when it is already set', () => {
		expect(toggledFlag('unflagged', 'rejected')).toBe('rejected')
		expect(toggledFlag('picked', 'rejected')).toBe('rejected')
		expect(toggledFlag('rejected', 'rejected')).toBe('unflagged')
		expect(toggledFlag('unflagged', 'unflagged')).toBe('unflagged')
	})
})

describe('flagStep', () => {
	// spec: LOUPE-005.13
	it('changes one picture, keeping its Keep RAW', () => {
		expect(flagStep({ target: target(10), before: PICKED_KEPT }, 'rejected')).toEqual({ picked: null, changes: [{ target: target(10), before: PICKED_KEPT, after: { flag: 'rejected', keepRaw: true } }] })
	})

	// spec: LOUPE-005.16
	it('is nothing for a locked picture or the flag it already has', () => {
		expect(flagStep({ target: target(10, true), before: UNFLAGGED }, 'rejected')).toBeNull()
		expect(flagStep({ target: target(10), before: REJECTED }, 'rejected')).toBeNull()
	})
})

describe('pickRestStep', () => {
	// spec: LOUPE-005.14, LOUPE-005.16
	it('picks the focused picture and rejects the others, leaving locked and rejected ones', () => {
		const step = pickRestStep({ target: target(20), before: UNFLAGGED }, [
			{ target: target(10), before: UNFLAGGED },
			{ target: target(30, true), before: UNFLAGGED },
			{ target: target(40), before: REJECTED },
			{ target: target(50), before: PICKED_KEPT },
		])

		expect(step).toEqual({
			picked: target(20),
			changes: [
				{ target: target(20), before: UNFLAGGED, after: { flag: 'picked', keepRaw: false } },
				{ target: target(10), before: UNFLAGGED, after: REJECTED },
				{ target: target(50), before: PICKED_KEPT, after: { flag: 'rejected', keepRaw: true } },
			],
		})
		expect(stepText(step!)).toBe('Picked IMG_20.JPG, rejected 2')
	})

	// spec: LOUPE-005.14
	it('rejects only, from the shown photo\'s card, and keeps a picked focus as it is', () => {
		expect(pickRestStep(null, [{ target: target(10), before: UNFLAGGED }])).toEqual({ picked: null, changes: [{ target: target(10), before: UNFLAGGED, after: REJECTED }] })
		expect(pickRestStep({ target: target(20), before: PICKED_KEPT }, [{ target: target(10), before: UNFLAGGED }])?.changes.map((change) => change.target.fileId)).toEqual([10])
	})

	// spec: LOUPE-005.16
	it('is nothing on a locked focus, or with nothing to change', () => {
		expect(pickRestStep({ target: target(20, true), before: UNFLAGGED }, [{ target: target(10), before: UNFLAGGED }])).toBeNull()
		expect(pickRestStep({ target: target(20), before: { flag: 'picked', keepRaw: false } }, [{ target: target(10), before: REJECTED }])).toBeNull()
		expect(pickRestStep(null, [])).toBeNull()
	})
})

describe('stepItems', () => {
	// spec: LOUPE-005.14
	it('saves every member\'s whole state, the counts on each picture\'s first member', () => {
		const step = pickRestStep({ target: target(20), before: REJECTED }, [{ target: target(10), before: UNFLAGGED }])!

		expect(stepItems(step)).toEqual([
			{ fileId: 20, flag: 'picked', keepRaw: false, counts: { pictures_picked: 1, pictures_rejected: -1 } },
			{ fileId: 21, flag: 'picked', keepRaw: false },
			{ fileId: 10, flag: 'rejected', keepRaw: false, counts: { pictures_decided: 1, pictures_rejected: 1 } },
			{ fileId: 11, flag: 'rejected', keepRaw: false },
		])
	})

	// spec: LOUPE-005.15
	it('takes a step back with the states from before and the counts negated', () => {
		const step = flagStep({ target: target(10), before: PICKED_KEPT }, 'rejected')!

		expect(stepItems(reversed(step))).toEqual([
			{ fileId: 10, flag: 'picked', keepRaw: true, counts: { pictures_picked: 1, pictures_rejected: -1 } },
			{ fileId: 11, flag: 'picked', keepRaw: true },
		])
		expect(reversed(reversed(step))).toEqual(step)
	})
})

describe('changesNaming', () => {
	// spec: LOUPE-005.17
	it('finds the changes whose picture has a member among the ids', () => {
		const step = pickRestStep(null, [{ target: target(10), before: UNFLAGGED }, { target: target(20), before: UNFLAGGED }])!

		expect(changesNaming(step, [21]).map((change) => change.target.fileId)).toEqual([20])
		expect(changesNaming(step, [])).toEqual([])
	})
})

describe('stepText', () => {
	// spec: LOUPE-005.15
	it('names a step in words', () => {
		expect(stepText(flagStep({ target: target(10), before: UNFLAGGED }, 'rejected')!)).toBe('Rejected IMG_10.JPG')
		expect(stepText(flagStep({ target: target(10), before: UNFLAGGED }, 'picked')!)).toBe('Picked IMG_10.JPG')
		expect(stepText(flagStep({ target: target(10), before: REJECTED }, 'unflagged')!)).toBe('Unflagged IMG_10.JPG')
		expect(stepText(pickRestStep(null, [{ target: target(10), before: UNFLAGGED }, { target: target(20), before: UNFLAGGED }])!)).toBe('Rejected 2 photos')
		expect(stepText(pickRestStep({ target: target(30), before: PICKED_KEPT }, [{ target: target(10), before: UNFLAGGED }, { target: target(20), before: UNFLAGGED }])!)).toBe('Rejected 2 photos')
	})
})
