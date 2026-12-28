// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { nextInfoState, parseInfoState } from '../../../../src/logic/info-overlay/state.ts'

describe('nextInfoState', () => {
	// spec: EDIT-009.1
	it('steps histogram, details, off and again histogram', () => {
		expect(nextInfoState('off')).toBe('histogram')
		expect(nextInfoState('histogram')).toBe('details')
		expect(nextInfoState('details')).toBe('off')
	})
})

describe('parseInfoState', () => {
	it.each(['off', 'histogram', 'details'])('keeps the stored state %s', (state) => {
		expect(parseInfoState(state)).toBe(state)
	})

	// spec: EDIT-009.1
	it.each([['unknown', 'both'], ['missing', undefined], ['null', null], ['a number', 1], ['a list', ['details']]])('reads a %s stored value as off', (_, value) => {
		expect(parseInfoState(value)).toBe('off')
	})
})
