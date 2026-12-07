// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { isBlockedWrite } from '../smoke/write-guard.ts'

const BASE = 'https://cloud.example.org/nc'
const API = `${BASE}/index.php/apps/honeycomb/api/v1`

describe('isBlockedWrite', () => {
	it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('blocks a %s to the app API', (method) => {
		expect(isBlockedWrite(method, `${API}/settings`, BASE)).toBe(true)
	})

	it('blocks a lower-case verb', () => {
		expect(isBlockedWrite('put', `${API}/view-state`, BASE)).toBe(true)
	})

	it.each(['GET', 'HEAD', 'OPTIONS'])('lets a %s to the app API through', (method) => {
		expect(isBlockedWrite(method, `${API}/stats`, BASE)).toBe(false)
	})

	it('lets a write outside the app API through, as Nextcloud sends its own', () => {
		expect(isBlockedWrite('POST', `${BASE}/index.php/login`, BASE)).toBe(false)
		expect(isBlockedWrite('POST', 'https://other.example.org/index.php/apps/honeycomb/api/v1/settings', BASE)).toBe(false)
	})

	it.each(['POST', 'PUT', 'DELETE'])('blocks a %s to the app API under pretty URLs', (method) => {
		expect(isBlockedWrite(method, `${BASE}/apps/honeycomb/api/v1/settings`, BASE)).toBe(true)
	})

	it('lets a read under pretty URLs and a write to another app through', () => {
		expect(isBlockedWrite('GET', `${BASE}/apps/honeycomb/api/v1/stats`, BASE)).toBe(false)
		expect(isBlockedWrite('PUT', `${BASE}/apps/honeycombx/api/v1/settings`, BASE)).toBe(false)
		expect(isBlockedWrite('PUT', 'https://cloud.example.org/nc2/apps/honeycomb/api/v1/settings', BASE)).toBe(false)
	})

	it('blocks the app API under a base URL with a trailing slash', () => {
		expect(isBlockedWrite('DELETE', `${API}/library/folders/7/done`, `${BASE}/`)).toBe(true)
	})
})
