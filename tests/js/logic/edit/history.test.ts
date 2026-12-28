// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { createHistory } from '../../../../src/logic/edit/history.ts'

const at = (exposure: number): EditSettings => ({ values: { exposure }, grayscale: false, crop: null })

/** A history that starts at 0 and then takes one step per value. */
function walked(limit: number, ...steps: number[]) {
	const history = createHistory(limit)
	history.commit(at(0))
	for (const value of steps) {
		history.begin(`to ${value}`)
		history.commit(at(value))
	}
	return history
}

describe('createHistory', () => {
	it('has nothing to undo or redo when empty or at its start', () => {
		expect([createHistory(3).undo(), createHistory(3).redo()]).toEqual([null, null])
		expect([walked(3).undo(), walked(3).redo()]).toEqual([null, null])
	})

	it('undoes and redoes labelled steps in order', () => {
		const history = walked(5, 1, 2)

		expect(history.undo()).toEqual({ label: 'to 2', settings: at(1) })
		expect(history.undo()).toEqual({ label: 'to 1', settings: at(0) })
		expect(history.undo()).toBeNull()
		expect(history.redo()).toEqual({ label: 'to 1', settings: at(1) })
		expect(history.redo()).toEqual({ label: 'to 2', settings: at(2) })
		expect(history.redo()).toBeNull()
	})

	// spec: EDIT-004.8
	it('clears redo with a new step after an undo', () => {
		const history = walked(5, 1, 2)

		history.undo()
		history.begin('to 3')
		history.commit(at(3))

		expect(history.redo()).toBeNull()
		expect(history.undo()).toEqual({ label: 'to 3', settings: at(1) })
	})

	// spec: EDIT-004.8
	it('drops the oldest step beyond the limit', () => {
		const history = walked(2, 1, 2, 3)

		expect(history.undo()?.settings).toEqual(at(2))
		expect(history.undo()?.settings).toEqual(at(1))
		expect(history.undo()).toBeNull()
	})
})
