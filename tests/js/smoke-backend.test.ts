// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { isUnlistedWrite } from '../acceptance/write-guard.ts'
import { matchesHost, routeDecision, smokeBackend, toBackend } from '../smoke/backend.ts'
import { isBlockedWrite } from '../smoke/write-guard.ts'

const BASE = 'https://cloud.example.org'
const TARGET = { backend: 'http://192.0.2.10:8080', user: 'andy', password: 'app-pw' }

describe('smokeBackend', () => {
	it('is null when unset or empty', () => {
		expect(smokeBackend({})).toBeNull()
		expect(smokeBackend({ HONEYCOMB_SMOKE_BACKEND: '  ' })).toBeNull()
	})

	it('drops trailing slashes', () => {
		expect(smokeBackend({ HONEYCOMB_SMOKE_BACKEND: 'http://192.0.2.10:8080//' })).toBe('http://192.0.2.10:8080')
	})

	it('rejects a value that is no http(s) address', () => {
		expect(() => smokeBackend({ HONEYCOMB_SMOKE_BACKEND: '192.0.2.10:8080' })).toThrow('HONEYCOMB_SMOKE_BACKEND must be an http(s) address')
	})
})

describe('matchesHost', () => {
	it('matches the host with its port only', () => {
		expect(matchesHost(`${BASE}/index.php/login`, BASE)).toBe(true)
		expect(matchesHost('https://cdn.example.org/a.js', BASE)).toBe(false)
		expect(matchesHost('https://cloud.example.org:8443/a', BASE)).toBe(false)
		expect(matchesHost('not a url', BASE)).toBe(false)
	})
})

describe('toBackend', () => {
	it('keeps path and query, sets Host, https and Basic auth, and replaces a sent Authorization', () => {
		const routed = toBackend(`${BASE}/index.php/apps/honeycomb/?a=1`, { Accept: 'text/html', Authorization: 'Bearer x', Host: 'wrong', 'X-Forwarded-Proto': 'http' }, TARGET)
		expect(routed.url).toBe('http://192.0.2.10:8080/index.php/apps/honeycomb/?a=1')
		expect(routed.headers).toEqual({
			Accept: 'text/html',
			host: 'cloud.example.org',
			'x-forwarded-proto': 'https',
			authorization: `Basic ${Buffer.from('andy:app-pw').toString('base64')}`,
		})
	})
})

describe('routeDecision', () => {
	const api = `${BASE}/index.php/apps/honeycomb/api/v1`

	it('refuses a blocked write in backend mode, as without it', () => {
		expect(routeDecision({ method: 'PUT', url: `${api}/settings` }, BASE, TARGET.backend, isBlockedWrite)).toBe('abort')
		expect(routeDecision({ method: 'PUT', url: `${api}/settings` }, BASE, null, isBlockedWrite)).toBe('abort')
		expect(routeDecision({ method: 'DELETE', url: `${api}/flags` }, BASE, TARGET.backend, isUnlistedWrite)).toBe('abort')
	})

	it('forwards a read of the base host to the backend and lets other hosts pass', () => {
		expect(routeDecision({ method: 'GET', url: `${api}/stats` }, BASE, TARGET.backend, isBlockedWrite)).toBe('forward')
		expect(routeDecision({ method: 'GET', url: 'https://cdn.example.org/a.js' }, BASE, TARGET.backend, isBlockedWrite)).toBe('continue')
	})

	it('sends everything as it is without a backend', () => {
		expect(routeDecision({ method: 'GET', url: `${api}/stats` }, BASE, null, isBlockedWrite)).toBe('continue')
	})
})
