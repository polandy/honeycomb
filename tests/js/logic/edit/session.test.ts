// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { neutral } from '../../../../src/logic/edit/schema.ts'
import { createSession } from '../../../../src/logic/edit/session.ts'

const SOURCE: SourceFacts = { kind: 'rendered' }
const set = (settings: EditSettings, values: Record<string, number>): EditSettings => ({ ...settings, values: { ...settings.values, ...values } })
const saved = set(neutral(SOURCE), { contrast: 10 })
const open = () => createSession(saved, SOURCE)
const exposureOf = (session: ReturnType<typeof open>) => session.result().values.exposure

/** Sets Exposure as one change. */
function slide(session: ReturnType<typeof open>, exposure: number): void {
	session.change(set(session.result(), { exposure }))
}

/** How many undo steps the session holds. */
function steps(session: ReturnType<typeof open>): number {
	let count = 0
	while (session.undo()) {
		count += 1
	}
	return count
}

describe('createSession', () => {
	it('starts at the saved edit, clean, with nothing to undo', () => {
		const session = open()

		expect(session.result()).toEqual(saved)
		expect(session.dirty).toBe(false)
		expect([session.undo(), session.redo()]).toEqual([false, false])
	})

	// spec: EDIT-004.8
	it('makes a drag of many changes one step', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 0.5)
		slide(session, 1)
		slide(session, 1.5)
		session.gestureEnd()

		expect(exposureOf(session)).toBe(1.5)
		expect(session.undo()).toBe(true)
		expect(exposureOf(session)).toBe(0)
		expect(session.undo()).toBe(false)
		expect(session.redo()).toBe(true)
		expect(exposureOf(session)).toBe(1.5)
	})

	// spec: EDIT-004.8
	it('adds no step for a drag that ends where it began', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 2)
		slide(session, 0)
		session.gestureEnd()

		expect(steps(session)).toBe(0)
	})

	it('adds no step for a change or an action that changes nothing', () => {
		const session = open()

		slide(session, 0)
		session.apply('Reset', (settings) => ({ ...settings }))
		session.gestureEnd()

		expect(steps(session)).toBe(0)
	})

	it('makes a change outside a gesture one step each', () => {
		const session = open()

		slide(session, 1)
		slide(session, 2)

		expect(steps(session)).toBe(2)
	})

	// spec: EDIT-004.8
	it('makes an applied action one step, after ending an open drag', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 1)
		session.apply('Reset', () => neutral(SOURCE))

		expect(session.result()).toEqual(neutral(SOURCE))
		session.undo()
		expect(session.result()).toEqual(set(saved, { exposure: 1 }))
		session.undo()
		expect(session.result()).toEqual(saved)
	})

	it('keeps the first start of a drag started twice', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 1)
		session.gestureStart('Exposure')
		slide(session, 2)
		session.gestureEnd()

		expect(steps(session)).toBe(1)
	})

	it('ends an open drag before it undoes or redoes', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 1)

		expect(session.undo()).toBe(true)
		expect(session.result()).toEqual(saved)
		session.gestureStart('Exposure')
		slide(session, 3)
		expect(session.redo()).toBe(false)
		expect(exposureOf(session)).toBe(3)
	})

	// spec: EDIT-004.8
	it('clears redo with a new change after an undo', () => {
		const session = open()

		slide(session, 1)
		session.undo()
		slide(session, 2)

		expect(session.redo()).toBe(false)
		expect(exposureOf(session)).toBe(2)
	})

	// spec: EDIT-004.8
	it('keeps 50 steps and drops the oldest', () => {
		const session = open()

		for (let step = 1; step <= 51; step += 1) {
			slide(session, step * 0.05)
		}

		expect(steps(session)).toBe(50)
		expect(exposureOf(session)).toBe(0.05)
	})

	it('is clean again after undoing everything', () => {
		const session = open()

		slide(session, 1)
		session.apply('Black and white', (settings) => ({ ...settings, grayscale: true }))
		expect(session.dirty).toBe(true)
		session.undo()
		session.undo()

		expect(session.dirty).toBe(false)
	})

	it('returns the saved edit on cancel and forgets the steps', () => {
		const session = open()

		session.gestureStart('Exposure')
		slide(session, 1)

		expect(session.cancel()).toEqual(saved)
		expect(session.result()).toEqual(saved)
		expect(session.dirty).toBe(false)
		expect([session.undo(), session.redo()]).toEqual([false, false])
	})

	it('counts a missing value of a RAW as its as-shot neutral', () => {
		const source: SourceFacts = { kind: 'raw', asShot: { temperature: 4850, tint: 7 } }
		const session = createSession({ values: {}, grayscale: false, crop: null }, source)

		session.apply('Reset', () => neutral(source))

		expect(session.dirty).toBe(false)
		expect(session.undo()).toBe(false)
	})
})

describe('the orientation of the open edit', () => {
	const turnedRight = (session: ReturnType<typeof open>) => session.applyState('Turn', (state) => ({ ...state, orientation: 6 }))

	// spec: EDIT-005.5
	it('is one step together with the settings, and a change of either is a change', () => {
		const session = createSession(saved, SOURCE, 3)
		expect(session.state()).toEqual({ settings: saved, orientation: 3 })

		session.applyState('Turn', ({ settings }) => ({ settings: set(settings, { exposure: 1 }), orientation: 8 }))
		expect(session.dirty).toBe(true)
		expect(session.undo()).toBe(true)
		expect(session.state()).toEqual({ settings: saved, orientation: 3 })
		expect(session.dirty).toBe(false)
		expect(session.undo()).toBe(false)
		expect(session.redo()).toBe(true)
		expect([session.state().orientation, exposureOf(session)]).toEqual([8, 1])
	})

	// spec: EDIT-005.6
	it('stays when settings change, reset or slide', () => {
		const session = open()
		turnedRight(session)

		slide(session, 1)
		session.apply('Reset', () => neutral(SOURCE))

		expect(session.state().orientation).toBe(6)
		expect(steps(session)).toBe(3)
	})

	it('goes back to the saved one on cancel', () => {
		const session = open()
		turnedRight(session)

		session.cancel()

		expect([session.state().orientation, session.dirty]).toEqual([1, false])
	})
})
