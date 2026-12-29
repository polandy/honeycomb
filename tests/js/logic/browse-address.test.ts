// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { addsHistoryEntry, browsedFolder, browseHash, pageHash, parseBrowseHash, searchHash } from '../../../src/logic/browse-address.ts'
import { locationHash } from '../../../src/logic/cull-location.ts'

describe('browseHash', () => {
	// spec: BROWSE-006.1
	it('names the folder segment by segment, the Cull view and the loupe\'s photo', () => {
		expect(browseHash({ path: '/Photos/2026/Autumn Zurich', subfolders: false, view: 'cull', fileId: 4711 })).toBe('#/browse/Photos/2026/Autumn%20Zurich?v=1&view=cull&photo=4711')
	})

	// spec: BROWSE-006.1
	it('writes only the version for the Browse view without subfolders and loupe, and sub=1 with subfolders', () => {
		expect(browseHash({ path: '/Photos/B', subfolders: false, view: 'browse', fileId: null })).toBe('#/browse/Photos/B?v=1')
		expect(browseHash({ path: '/Photos/B', subfolders: true, view: 'browse', fileId: null })).toBe('#/browse/Photos/B?v=1&sub=1')
	})

	// spec: BROWSE-006.1
	it('encodes a slash-free segment\'s reserved characters and round-trips them', () => {
		const address = { path: '/Ä?&#/100% #2', subfolders: true, view: 'browse', fileId: 9 } as const

		expect(browseHash(address)).toBe('#/browse/%C3%84%3F%26%23/100%25%20%232?v=1&sub=1&photo=9')
		expect(parseBrowseHash(browseHash(address))).toEqual({ kind: 'address', address })
	})

	// spec: BROWSE-006.1
	it('round-trips the home folder', () => {
		const address = { path: '', subfolders: false, view: 'browse', fileId: null } as const

		expect(parseBrowseHash(browseHash(address))).toEqual({ kind: 'address', address })
	})
})

describe('parseBrowseHash', () => {
	// spec: BROWSE-006.7
	it('reads folder, subfolders, view and photo', () => {
		expect(parseBrowseHash('#/browse/Photos/2026/B?v=1&photo=4711')).toEqual({ kind: 'address', address: { path: '/Photos/2026/B', subfolders: false, view: 'browse', fileId: 4711 } })
		expect(parseBrowseHash('#/browse/Photos/2026/B?photo=12&view=cull&sub=1&v=1')).toEqual({ kind: 'address', address: { path: '/Photos/2026/B', subfolders: true, view: 'cull', fileId: 12 } })
	})

	// spec: BROWSE-006.8
	it.each([
		['no version', '#/browse/Photos/2026/B?photo=4711'],
		['no query at all', '#/browse/Photos/2026/B'],
		['another version', '#/browse/Photos/B?v=2'],
		['a malformed segment', '#/browse/Photos/%E0%A4%A?v=1'],
		['an unknown view', '#/browse/Photos/B?v=1&view=grid'],
		['a photo that is no file id', '#/browse/Photos/B?v=1&photo=0'],
		['a photo as text', '#/browse/Photos/B?v=1&photo=IMG_0310'],
		['subfolders other than 1', '#/browse/Photos/B?v=1&sub=true'],
	])('ignores an address with %s', (_case, hash) => {
		expect(parseBrowseHash(hash)).toEqual({ kind: 'ignored' })
	})

	// spec: BROWSE-006.11
	it.each([
		['an empty hash', ''],
		['a cull address', locationHash({ paths: ['/Photos/B'], subfolders: false }, null)],
		['another page\'s hash', '#open=settings'],
	])('reads %s as no Browse address', (_case, hash) => {
		expect(parseBrowseHash(hash)).toEqual({ kind: 'none' })
	})
})

describe('pageHash', () => {
	// spec: BROWSE-006.1
	it('is the Browse address for one folder, in either view', () => {
		expect(pageHash({ paths: ['/Photos/B'], subfolders: true }, 'browse', null)).toBe('#/browse/Photos/B?v=1&sub=1')
		expect(pageHash({ paths: ['/Photos/B'], subfolders: false }, 'cull', 7)).toBe('#/browse/Photos/B?v=1&view=cull&photo=7')
	})

	// spec: BROWSE-006.11
	it('is the cull address for several folders or excluded subfolders, and empty without a set', () => {
		const several = { paths: ['/A', '/B'], subfolders: false }
		const excluded = { paths: ['/A'], subfolders: true, excluded: ['/A/x'] }

		expect(pageHash(several, 'browse', 3)).toBe(locationHash(several, 3))
		expect(pageHash(excluded, 'cull', null)).toBe(locationHash(excluded, null))
		expect(pageHash(null, 'browse', null)).toBe('')
	})

	// spec: BROWSE-006.12
	it('is the cull address for a folder the tree cannot open', () => {
		const outside = { paths: ['/Elsewhere'], subfolders: false }
		const browsable = (path: string) => path.startsWith('/Photos/')

		expect(pageHash(outside, 'cull', 7, browsable)).toBe(locationHash(outside, 7))
		expect(pageHash({ paths: ['/Photos/B'], subfolders: false }, 'cull', 7, browsable)).toBe('#/browse/Photos/B?v=1&view=cull&photo=7')
	})

	it('names the folder only for one without exclusions', () => {
		expect(browsedFolder({ paths: ['/A'], subfolders: true, excluded: [] })).toBe('/A')
		expect(browsedFolder({ paths: ['/A'], subfolders: true, excluded: ['/A/x'] })).toBeNull()
		expect(browsedFolder(null)).toBeNull()
	})
})

describe('searchHash', () => {
	// spec: BROWSE-006.2
	it('names the query, and the folder of This folder segment by segment', () => {
		expect(searchHash({ query: 'dolo', folder: null })).toBe('#/browse/search?v=1&q=dolo')
		expect(searchHash({ query: 'dolo', folder: '/Photos/2026' })).toBe('#/browse/search?v=1&q=dolo&in=Photos/2026')
	})

	// spec: BROWSE-006.2
	it.each([
		{ query: 'a&b=c #1 100% +x ä', folder: null },
		{ query: 'img 1', folder: '/Photos/Ä?&#/100% #2 + 3' },
	])('round-trips $query in $folder', (search) => {
		expect(parseBrowseHash(searchHash(search))).toEqual({ kind: 'search', search })
	})

	it('reads a folder named search without a query as that folder', () => {
		expect(parseBrowseHash('#/browse/search?v=1')).toMatchObject({ kind: 'address', address: { path: '/search' } })
	})

	// spec: BROWSE-006.17
	it.each(['#/browse/search?q=dolo', '#/browse/search?v=2&q=dolo', '#/browse/search?v=1&q=', '#/browse/search?v=1&q=d', '#/browse/search?v=1&q=%20d%20', '#/browse/search?v=1&q=dolo&in='])('ignores %s', (hash) => {
		expect(parseBrowseHash(hash)).toEqual({ kind: 'ignored' })
	})
})

describe('addsHistoryEntry over a search', () => {
	const A = '#/browse/Photos/A?v=1'
	const SEARCH = '#/browse/search?v=1&q=dolo'

	// spec: BROWSE-006.5
	it('adds one entry when the results show and none for a refined query or scope', () => {
		expect(addsHistoryEntry(A, SEARCH)).toBe(true)
		expect(addsHistoryEntry(SEARCH, '#/browse/search?v=1&q=dolom')).toBe(false)
		expect(addsHistoryEntry(SEARCH, `${SEARCH}&in=Photos/A`)).toBe(false)
	})

	// spec: BROWSE-006.6
	it('adds an entry for a folder opened from the results and replaces them when the search closes', () => {
		expect(addsHistoryEntry(SEARCH, A, true)).toBe(true)
		expect(addsHistoryEntry(SEARCH, A, false)).toBe(false)
		expect(addsHistoryEntry(SEARCH, '', true)).toBe(false)
	})
})

describe('addsHistoryEntry', () => {
	const A = '#/browse/Photos/A?v=1'
	const B = '#/browse/Photos/B?v=1'

	// spec: BROWSE-006.3
	it('adds an entry when another folder of Browse opens', () => {
		expect(addsHistoryEntry(A, B)).toBe(true)
	})

	// spec: BROWSE-006.4
	it.each([
		['the loupe opens', `${A}&photo=4`],
		['the view switches', `${A}&view=cull`],
		['subfolders are included', `${A}&sub=1`],
	])('replaces the entry when %s', (_case, next) => {
		expect(addsHistoryEntry(A, next)).toBe(false)
	})

	// spec: BROWSE-006.3
	it.each([
		['from no address', '', A],
		['from a cull address', locationHash({ paths: ['/A', '/B'], subfolders: false }, null), B],
		['to the folders', A, ''],
		['from an ignored address', '#/browse/Photos/A', B],
	])('replaces the entry %s', (_case, current, next) => {
		expect(addsHistoryEntry(current, next)).toBe(false)
	})
})
