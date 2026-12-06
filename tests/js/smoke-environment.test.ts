// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { smokeTarget } from '../smoke/environment.ts'

describe('smokeTarget', () => {
	it('reads the three variables and drops a trailing slash of the URL', () => {
		expect(smokeTarget({ HONEYCOMB_SMOKE_URL: 'https://cloud.example.org/', HONEYCOMB_SMOKE_USER: 'andy', HONEYCOMB_SMOKE_PASSWORD: 'pw' }))
			.toEqual({ url: 'https://cloud.example.org', user: 'andy', password: 'pw' })
	})

	it('names every missing variable, and an empty one counts as missing', () => {
		expect(() => smokeTarget({ HONEYCOMB_SMOKE_URL: 'https://cloud.example.org', HONEYCOMB_SMOKE_USER: '' }))
			.toThrow('Set HONEYCOMB_SMOKE_USER, HONEYCOMB_SMOKE_PASSWORD to run')
	})
})
