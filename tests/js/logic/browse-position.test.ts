// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { normaliseBrowsePath, parseBrowsePosition } from '../../../src/logic/browse-position.ts'

describe('parseBrowsePosition', () => {
	// spec: BROWSE-004.1
	it('reads the stored folder, subfolders and focused photo', () => {
		expect(parseBrowsePosition({ path: '/Photos/B', subfolders: true, fileId: 310 })).toEqual({ path: '/Photos/B', subfolders: true, fileId: 310 })
		expect(parseBrowsePosition({ path: '/Photos/B', subfolders: false, fileId: null })).toEqual({ path: '/Photos/B', subfolders: false, fileId: null })
	})

	// spec: BROWSE-004.5
	it.each([
		['nothing stored', null],
		['text', '/Photos/B'],
		['an empty path', { path: '', subfolders: false, fileId: null }],
		['subfolders as text', { path: '/B', subfolders: 'no', fileId: null }],
		['a missing file id', { path: '/B', subfolders: false }],
		['a file id as text', { path: '/B', subfolders: false, fileId: '310' }],
		['a file id of 0', { path: '/B', subfolders: false, fileId: 0 }],
		['a fractional file id', { path: '/B', subfolders: false, fileId: 1.5 }],
	])('reads %s as no position', (_case, value) => {
		expect(parseBrowsePosition(value)).toBeNull()
	})
})

describe('normaliseBrowsePath', () => {
	// spec: BROWSE-004.9
	it.each([
		['Photos/2025', '/Photos/2025'],
		['/Photos/2025', '/Photos/2025'],
		['//Photos//2025/', '/Photos/2025'],
		['/', '/'],
		['', ''],
	])('reads %j as %j', (path, expected) => {
		expect(normaliseBrowsePath(path)).toBe(expected)
	})

	// spec: BROWSE-004.9
	it('normalises the path of a stored position', () => {
		expect(parseBrowsePosition({ path: 'Photos/2025', subfolders: true, fileId: null })).toEqual({ path: '/Photos/2025', subfolders: true, fileId: null })
	})
})
