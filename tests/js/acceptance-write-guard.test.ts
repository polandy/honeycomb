// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { acceptanceFolder, largeFolder } from '../acceptance/environment.ts'
import { ALLOWED_WRITES, isUnlistedWrite } from '../acceptance/write-guard.ts'
import { BOOKKEEPING_WRITES } from '../smoke/write-guard.ts'

const BASE = 'https://cloud.example.org/nc'
const API = `${BASE}/index.php/apps/honeycomb/api/v1`
// The same API under pretty URLs, without the front controller in the path.
const PRETTY_API = `${BASE}/apps/honeycomb/api/v1`

describe('isUnlistedWrite', () => {
	it.each(ALLOWED_WRITES)('lets %s through', (entry) => {
		const [method, endpoint] = entry.split(' ') as [string, string]
		expect(isUnlistedWrite(method, `${API}/${endpoint}`, BASE)).toBe(false)
	})

	it.each([
		['POST', 'trash'],
		['POST', 'move'],
		['POST', 'cleanup'],
		['POST', 'folders'],
		['POST', 'sidecars/orphaned/job'],
		['POST', 'sidecars/orphaned/job/run'],
		['DELETE', 'sidecars/orphaned/job'],
		['DELETE', 'xmp-cache'],
		['DELETE', 'library/folders/7/done'],
		['PUT', 'settings'],
		['PUT', 'series'],
		['POST', 'immich/c1/write'],
		['PUT', 'immich/c1/decisions'],
	])('blocks %s %s', (method, endpoint) => {
		expect(isUnlistedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})

	it.each(ALLOWED_WRITES)('lets %s through under pretty URLs', (entry) => {
		const [method, endpoint] = entry.split(' ') as [string, string]
		expect(isUnlistedWrite(method, `${PRETTY_API}/${endpoint}`, BASE)).toBe(false)
	})

	it('blocks an unlisted write under pretty URLs, as with the front controller', () => {
		expect(isUnlistedWrite('PUT', `${PRETTY_API}/settings`, BASE)).toBe(true)
		expect(isUnlistedWrite('POST', `${PRETTY_API}/trash`, `${BASE}/`)).toBe(true)
		expect(isUnlistedWrite('PUT', `${API}/settings`, BASE)).toBe(true)
	})

	it.each(['immich/c1/counts', 'immich/c1/assets', 'immich/7f3a-b2/counts?x=1', 'immich/c1/assets/'])('lets the read POST %s through', (endpoint) => {
		expect(isUnlistedWrite('POST', `${API}/${endpoint}`, BASE)).toBe(false)
		expect(isUnlistedWrite('POST', `${PRETTY_API}/${endpoint}`, BASE)).toBe(false)
	})

	it.each(['download/check', 'download'])('lets the read POST %s through', (endpoint) => {
		expect(isUnlistedWrite('POST', `${API}/${endpoint}`, BASE)).toBe(false)
		expect(isUnlistedWrite('POST', `${PRETTY_API}/${endpoint}`, BASE)).toBe(false)
	})

	it.each([
		['PUT', 'download'],
		['DELETE', 'download/check'],
		['POST', 'download/other'],
		['POST', 'download/check/x'],
		['POST', 'downloads'],
		['POST', 'trash'],
	])('blocks %s %s next to the download POSTs', (method, endpoint) => {
		expect(isUnlistedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})

	it('lets the flags lookup, a read by POST, through', () => {
		expect(isUnlistedWrite('POST', `${API}/flags/lookup`, BASE)).toBe(false)
		expect(isUnlistedWrite('POST', `${PRETTY_API}/flags/lookup`, BASE)).toBe(false)
	})

	it.each([
		['POST', 'flags'],
		['POST', 'flags/lookup/x'],
		['POST', 'flags/lookups'],
		['PUT', 'flags/lookup'],
		['DELETE', 'flags/lookup'],
	])('blocks %s %s next to the flags lookup', (method, endpoint) => {
		expect(isUnlistedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})

	it.each([
		['PUT', 'immich/c1/counts'],
		['DELETE', 'immich/c1/assets'],
		['POST', 'immich/c1/assets/9'],
		['POST', 'immich/c1/counts/x'],
		['POST', 'immich/counts'],
		['POST', 'immich/c1/c2/assets'],
		['POST', 'immich/c1/assetsx'],
		['POST', 'xmmich/c1/counts'],
		['POST', 'immich/c1/write?x=/counts'],
	])('blocks %s %s, which is no read POST', (method, endpoint) => {
		expect(isUnlistedWrite(method, `${API}/${endpoint}`, BASE)).toBe(true)
	})

	it('lets a read POST through only in v1', () => {
		expect(isUnlistedWrite('POST', `${BASE}/apps/honeycomb/api/v2/immich/c1/counts`, BASE)).toBe(true)
	})

	it('blocks a write to the app API outside v1', () => {
		expect(isUnlistedWrite('PUT', `${BASE}/apps/honeycomb/api/v2/flags`, BASE)).toBe(true)
	})

	it('lets the bookkeeping writes of a folder open through', () => {
		expect(isUnlistedWrite('PUT', `${PRETTY_API}/flags/sidecar-etags`, BASE)).toBe(false)
		expect(isUnlistedWrite('POST', `${PRETTY_API}/flags/take-over`, BASE)).toBe(false)
	})

	it('matches the whole endpoint, not a prefix', () => {
		expect(isUnlistedWrite('PUT', `${API}/flags/take-over`, BASE)).toBe(true)
		expect(isUnlistedWrite('PUT', `${API}/flagsx`, BASE)).toBe(true)
	})

	it('ignores a query string and a trailing slash', () => {
		expect(isUnlistedWrite('PUT', `${API}/flags?x=1`, BASE)).toBe(false)
		expect(isUnlistedWrite('PUT', `${API}/flags/`, `${BASE}/`)).toBe(false)
		expect(isUnlistedWrite('POST', `${API}/trash?x=flags`, BASE)).toBe(true)
	})

	it('blocks a lower-case verb', () => {
		expect(isUnlistedWrite('post', `${API}/trash`, BASE)).toBe(true)
	})

	it.each(['GET', 'HEAD', 'OPTIONS'])('lets a %s through', (method) => {
		expect(isUnlistedWrite(method, `${API}/trash`, BASE)).toBe(false)
	})

	it('lets a write outside the app API through', () => {
		expect(isUnlistedWrite('POST', `${BASE}/index.php/login`, BASE)).toBe(false)
		expect(isUnlistedWrite('POST', 'https://cloud.example.org/nc2/apps/honeycomb/api/v1/trash', BASE)).toBe(false)
	})

	it('allows the app\'s own bookkeeping and the reversible decisions', () => {
		expect(ALLOWED_WRITES).toEqual(expect.arrayContaining([...BOOKKEEPING_WRITES, 'PUT flags', 'PUT sidecars', 'PUT view-state']))
	})

	it('lists no destructive endpoint', () => {
		expect(ALLOWED_WRITES.filter((entry) => /trash|move|cleanup|immich|DELETE|settings/.test(entry))).toEqual([])
	})
})

describe('the acceptance folders', () => {
	it('names the variable when the folder is unset or blank', () => {
		expect(() => acceptanceFolder({})).toThrow('Set HONEYCOMB_ACCEPTANCE_FOLDER')
		expect(() => acceptanceFolder({ HONEYCOMB_ACCEPTANCE_FOLDER: '/' })).toThrow('Set HONEYCOMB_ACCEPTANCE_FOLDER')
	})

	it('trims the slashes of the folder', () => {
		expect(acceptanceFolder({ HONEYCOMB_ACCEPTANCE_FOLDER: '/Photos/2025/' })).toBe('Photos/2025')
	})

	it('has no large folder unless the variable is set', () => {
		expect(largeFolder({})).toBeNull()
		expect(largeFolder({ HONEYCOMB_ACCEPTANCE_LARGE_FOLDER: '/Archive/' })).toBe('Archive')
	})
})
