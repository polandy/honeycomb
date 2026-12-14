// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { BOOKKEEPING_WRITES, isBlockedWrite } from '../smoke/write-guard.ts'

const BASE = 'https://cloud.example.org/nc'
const API = `${BASE}/index.php/apps/honeycomb/api/v1`

describe('isBlockedWrite', () => {
	it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('blocks a %s to the app API', (method) => {
		expect(isBlockedWrite(method, `${API}/settings`, BASE)).toBe(true)
	})

	it.each(BOOKKEEPING_WRITES)('lets the app\'s own bookkeeping %s through in both URL forms', (entry) => {
		const [method, endpoint] = entry.split(' ') as [string, string]
		expect(isBlockedWrite(method, `${API}/${endpoint}`, BASE)).toBe(false)
		expect(isBlockedWrite(method, `${BASE}/apps/honeycomb/api/v1/${endpoint}?x=1`, BASE)).toBe(false)
	})

	it.each([
		['PUT', 'flags'],
		['PUT', 'sidecars'],
		['PUT', 'view-state'],
		['PUT', 'settings/lists/libraryRoots'],
		['POST', 'trash'],
		['DELETE', 'xmp-cache'],
		['POST', 'flags/take-over/x'],
		['PUT', 'library/scan'],
	])('blocks the decision or other write %s %s', (method, endpoint) => {
		expect(isBlockedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})

	it('lists no decision, view state, setting or destructive endpoint as bookkeeping', () => {
		expect(BOOKKEEPING_WRITES.filter((entry) => /^PUT (flags|sidecars|view-state)$|trash|move|cleanup|immich|DELETE|settings|folders/.test(entry))).toEqual([])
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

	it.each(['assets', 'counts'])('lets the read-only Immich POST %s through in both URL forms', (endpoint) => {
		expect(isBlockedWrite('POST', `${API}/immich/c1/${endpoint}`, BASE)).toBe(false)
		expect(isBlockedWrite('POST', `${BASE}/apps/honeycomb/api/v1/immich/c1/${endpoint}?x=1`, BASE)).toBe(false)
	})

	it.each([
		['PUT', 'immich/c1/counts'],
		['DELETE', 'immich/c1/assets'],
		['POST', 'immich/c1/move'],
		['POST', 'immich/c1/write'],
		['POST', 'immich/c1/assets/extra'],
		['POST', 'immich/counts'],
		['POST', 'immich/a/b/counts'],
		['POST', 'download'],
	])('still blocks %s %s', (method, endpoint) => {
		expect(isBlockedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})
})
