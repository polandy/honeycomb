// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CullStep } from '../../src/cull/cull-flow.ts'

import { describe, expect, it, vi } from 'vitest'
import { REJECT_HINT_MS, useToastedDecisions } from '../../src/cull/toasted-decisions.ts'

const HINT = 'Rejected photos are hidden; show them with the Rejected filter.'

const rejected = { kind: 'decision', names: ['IMG_0001'], change: { flag: 'rejected' } } as unknown as CullStep
const picked = { kind: 'decision', names: ['IMG_0001'], change: { flag: 'picked' } } as unknown as CullStep
const pickRest = { kind: 'pickRest', names: ['IMG_0001', 'IMG_0002'], picked: 'IMG_0001' } as unknown as CullStep
const reduction = { kind: 'reduction', names: [], series: 2, rejected: 3 } as unknown as CullStep

/** The decisions over a cull that records `step`, a seen flag the hint reads and writes, and the toasts shown. */
function setup(step: CullStep, seen = false) {
	const state = { seen }
	const show = vi.fn()
	const cull = {
		decide: () => step,
		pickRest: () => step,
		reduceSeries: () => step,
		takeSkipped: () => [],
	}
	const decisions = useToastedDecisions(cull as never, show, vi.fn(), { seen: () => state.seen, dismiss: () => (state.seen = true) })
	return { decisions, show, state }
}

describe('a decision that waits for a sidecar read', () => {
	// spec: XMP-003.55
	it('toasts its change with Undo once the read answered', () => {
		const show = vi.fn()
		let answer!: (step: CullStep | null) => void
		const cull = {
			decide: (_intent: unknown, _chosen: unknown, deferred: (step: CullStep | null) => void) => {
				answer = deferred
				return null
			},
			takeSkipped: () => [],
		}
		const decisions = useToastedDecisions(cull as never, show, vi.fn())

		decisions.decide({ kind: 'rating', rating: 3 } as never, [])
		expect(show).not.toHaveBeenCalled()
		answer(picked)

		expect(show).toHaveBeenCalledTimes(1)
		expect(show.mock.calls[0]![0]).toBe('Picked IMG_0001')
		expect(show.mock.calls[0]![1]).toMatchObject({ label: 'Undo' })
	})
})

describe('the first-reject hint', () => {
	// spec: LOUPE-003.9
	it('adds itself to the toast of the first reject, for longer, and is then dismissed', () => {
		const { decisions, show, state } = setup(rejected)

		decisions.decide({ flag: 'rejected' } as never, [])

		expect(show).toHaveBeenCalledTimes(1)
		expect(show.mock.calls[0]![0]).toBe(`Rejected IMG_0001. ${HINT}`)
		expect(show.mock.calls[0]![4]).toBe(REJECT_HINT_MS)
		expect(state.seen).toBe(true)
	})

	// spec: LOUPE-003.9
	it('says nothing once dismissed', () => {
		const { decisions, show } = setup(rejected, true)

		decisions.decide({ flag: 'rejected' } as never, [])

		expect(show.mock.calls[0]![0]).toBe('Rejected IMG_0001')
		expect(show.mock.calls[0]![4]).toBeUndefined()
	})

	// spec: LOUPE-003.9
	it('stays quiet for a change that rejects nothing and keeps the hint for later', () => {
		const { decisions, show, state } = setup(picked)

		decisions.decide({ flag: 'picked' } as never, [])

		expect(show.mock.calls[0]![0]).toBe('Picked IMG_0001')
		expect(state.seen).toBe(false)
	})

	// spec: LOUPE-003.9
	it('also speaks at pick-the-rest and a series reduction', () => {
		const first = setup(pickRest)
		first.decisions.pickRest({} as never, [])
		const second = setup(reduction)
		second.decisions.reduceSeries({} as never)

		expect(first.show.mock.calls[0]![0]).toContain(HINT)
		expect(second.show.mock.calls[0]![0]).toContain(HINT)
	})
})

describe('a flag said in the loupe\'s status line', () => {
	// spec: LOUPE-002.26
	it('says the change without a toast, and the first-reject hint in a toast of its own without Undo', () => {
		const { decisions, show, state } = setup(rejected)
		const said: string[] = []

		decisions.decideSaying({ kind: 'flag', flag: 'rejected' }, [], (text) => said.push(text))

		expect(said).toEqual(['Rejected IMG_0001'])
		expect(show).toHaveBeenCalledExactlyOnceWith(HINT, null, undefined, [], REJECT_HINT_MS)
		expect(state.seen).toBe(true)
	})

	// spec: LOUPE-002.26
	it('shows no toast at all once the hint was seen', () => {
		const { decisions, show } = setup(picked, true)
		const said: string[] = []
		decisions.decideSaying({ kind: 'flag', flag: 'picked' }, [], (text) => said.push(text))
		expect(said).toEqual(['Picked IMG_0001'])
		expect(show).not.toHaveBeenCalled()
	})

	// spec: LOUPE-002.25, LOUPE-002.26
	it('says what Undo took back and returns its step, nothing with no step', () => {
		const show = vi.fn()
		let steps: CullStep[] = [rejected]
		const cull = { undo: () => steps.pop() ?? null, takeSkipped: () => [] }
		const decisions = useToastedDecisions(cull as never, show, vi.fn())
		const said: string[] = []

		expect(decisions.undoSaying((text) => said.push(text))).toBe(rejected)
		steps = []
		expect(decisions.undoSaying((text) => said.push(text))).toBeNull()

		expect(said).toEqual(['Undid: Rejected IMG_0001'])
		expect(show).not.toHaveBeenCalled()
	})
})
