// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { ApiStatusError, errorCodeOf, internalRefOf } from '../../src/api/index.ts'

/** An axios error answering `status` with `data`. */
function answered(status: number, data: unknown): Error {
	return Object.assign(new Error('failed'), { response: { status, data } })
}

describe('internalRefOf', () => {
	// spec: APP-004.12
	it('reads the reference of an internal axios answer', () => {
		const error = answered(500, { error: 'internal', ref: 'a1b2c3d4' })

		expect(errorCodeOf(error)).toBe('internal')
		expect(internalRefOf(error)).toBe('a1b2c3d4')
	})

	// spec: APP-004.12
	it('reads the reference of an internal fetch answer', () => {
		expect(internalRefOf(new ApiStatusError(500, { error: 'internal', ref: 'a1b2c3d4' }, null))).toBe('a1b2c3d4')
	})

	// spec: APP-004.12
	it.each([
		['an internal answer without a reference', answered(500, { error: 'internal' })],
		['a reference that is no string', answered(500, { error: 'internal', ref: 4 })],
		['a reference of another error', answered(500, { error: 'storage', ref: 'a1b2c3d4' })],
		['a fetch answer without a body', new ApiStatusError(500, null, null)],
		['an error without an answer', new Error('offline')],
		['no error object', 'offline'],
	])('is null for %s', (_name, error) => {
		expect(internalRefOf(error)).toBeNull()
	})
})
