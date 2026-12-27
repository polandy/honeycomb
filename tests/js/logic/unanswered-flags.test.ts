// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagState } from '../../../src/logic/flag-settle.ts'

import { describe, expect, it } from 'vitest'
import { unansweredFlags } from '../../../src/logic/unanswered-flags.ts'

const target = { fileId: 10, name: 'IMG_10.JPG', members: [10, 11], locked: false }
const NONE: FlagState = { flag: 'unflagged', keepRaw: false }
const REJECTED: FlagState = { flag: 'rejected', keepRaw: false }
const PICKED: FlagState = { flag: 'picked', keepRaw: false }
const reject = { target, before: NONE, after: REJECTED }
const pick = { target, before: REJECTED, after: PICKED }
const unflag = { target, before: PICKED, after: NONE }

describe('unansweredFlags', () => {
	// spec: LOUPE-005.17
	it('goes back to the first state once every save of the picture is lost, in either order', () => {
		for (const order of [[0, 1], [1, 0]]) {
			const flags = unansweredFlags()
			const steps = [[reject], [pick]]
			const sent = steps.map((changes) => flags.sent(changes))

			expect(flags.answered(steps[order[0]!]!, sent[order[0]!]!, steps[order[0]!]!)).toEqual([])
			expect(flags.answered(steps[order[1]!]!, sent[order[1]!]!, steps[order[1]!]!)).toEqual([{ target, before: NONE, after: PICKED }])
		}
	})

	// spec: LOUPE-005.17
	it('goes back to the newest saved state, also when an older save answers after it', () => {
		const flags = unansweredFlags()
		const first = flags.sent([reject])
		const second = flags.sent([pick])
		const third = flags.sent([unflag])

		expect(flags.answered([pick], second, [])).toEqual([])
		expect(flags.answered([unflag], third, [unflag])).toEqual([])
		expect(flags.answered([reject], first, [])).toEqual([{ target, before: PICKED, after: NONE }])
	})

	// spec: LOUPE-005.17
	it('puts nothing back where every save was kept or the shown state is the saved one', () => {
		const flags = unansweredFlags()
		expect(flags.answered([reject], flags.sent([reject]), [])).toEqual([])

		const first = flags.sent([reject])
		const second = flags.sent([pick])
		expect(flags.answered([pick], second, [])).toEqual([])
		expect(flags.answered([reject], first, [reject])).toEqual([])
	})
})
