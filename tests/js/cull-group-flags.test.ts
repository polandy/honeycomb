// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { StoredDecision } from '../../src/logic/decision.ts'

import { describe, expect, it } from 'vitest'
import { cullGroupFlags } from '../../src/loupe/cull-group-flags.ts'
import { fakeCullContext } from './cull-context-fake.ts'

/** The real cull of the fake context, its JPEG+RAW pair (2 and 3) and the rows its showSaved got. */
async function cullWithPair() {
	const { context } = await fakeCullContext()
	const cull = context.cull
	const pair = cull.pictureOf(2)!
	const shown: number[][] = []
	const recording = { ...cull, showSaved: (rows: readonly StoredDecision[]) => {
		shown.push(rows.map((row) => row.fileId))
		cull.showSaved(rows)
	} }
	return { cull, pair, shown, flags: cullGroupFlags(recording) }
}

describe('cullGroupFlags', () => {
	// spec: LOUPE-005.18
	it('reads the cull\'s own state of a picture it holds, by either member, and nothing of one it does not', async () => {
		const { cull, pair, flags } = await cullWithPair()
		cull.decide({ kind: 'flag', flag: 'picked' }, [pair])

		expect(flags.held(2)).toEqual({ flag: 'picked', keepRaw: false })
		expect(flags.held(3)).toEqual({ flag: 'picked', keepRaw: false })
		expect(flags.held(999)).toBeNull()
	})

	// spec: LOUPE-005.18
	it('shows a flag of the group in the cull on the JPEG and the RAW, without an undo step', async () => {
		const { cull, pair, shown, flags } = await cullWithPair()

		flags.show([{ members: [3], state: { flag: 'rejected', keepRaw: true } }, { members: [999], state: { flag: 'rejected', keepRaw: false } }])

		expect(shown.map((ids) => ids.toSorted((a, b) => a - b))).toEqual([[2, 3]])
		expect(cull.decisionOf(pair)).toMatchObject({ flag: 'rejected', keepRaw: true })
		expect(cull.decisionOf(cull.pictureOf(1)!).flag).toBe('unflagged')
		expect(cull.undoable.value).toBe(false)
	})
	// spec: LOUPE-005.17, LOUPE-005.18
	it('puts a flag back only while the cull still shows the one the group gave', async () => {
		const { cull, pair, flags } = await cullWithPair()
		const rejected = { flag: 'rejected', keepRaw: false } as const
		const unflagged = { flag: 'unflagged', keepRaw: false } as const
		flags.show([{ members: [3], state: rejected }])

		flags.show([{ members: [3], state: unflagged, instead: { ...rejected, keepRaw: true } }])
		expect(cull.decisionOf(pair).flag).toBe('rejected')
		flags.show([{ members: [3], state: unflagged, instead: rejected }])
		expect(cull.decisionOf(pair).flag).toBe('unflagged')
		cull.decide({ kind: 'flag', flag: 'picked' }, [pair])
		flags.show([{ members: [3], state: unflagged, instead: rejected }])
		expect(cull.decisionOf(pair).flag).toBe('picked')
	})
})
