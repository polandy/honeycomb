// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { contextSegments, cullFilterName, cutMiddle, folderSegments, sameSegments } from '../../../src/logic/context-line.ts'
import { DEFAULT_FILTERS } from '../../../src/logic/picture-filter.ts'

const LIBRARY = { label: 'Library', to: { kind: 'library' } } as const
const labels = (segments: readonly { label: string }[]) => segments.map((segment) => segment.label)

describe('folderSegments', () => {
	// spec: LOUPE-001.41
	it('names each folder of the path, each leading to its own folder', () => {
		expect(folderSegments('/Photos/2026/2026-07-18 Lavaredo')).toEqual([
			{ label: 'Photos', to: { kind: 'folder', path: '/Photos' } },
			{ label: '2026', to: { kind: 'folder', path: '/Photos/2026' } },
			{ label: '2026-07-18 Lavaredo', to: { kind: 'folder', path: '/Photos/2026/2026-07-18 Lavaredo' } },
		])
	})

	// spec: LOUPE-001.41
	it('has no segment for the home folder, with or without a slash, nor for a trailing slash', () => {
		expect(folderSegments('/')).toEqual([])
		expect(folderSegments('')).toEqual([])
		expect(labels(folderSegments('Photos/2026/'))).toEqual(['Photos', '2026'])
	})

	// spec: LOUPE-001.41
	it('starts at the library root that holds the folder, the longest one where roots nest', () => {
		const roots = ['/Photos', '/Photos/Family', '/Pho']
		expect(folderSegments('/Photos/Family/2025/Christmas', roots)).toEqual([
			{ label: 'Family', to: { kind: 'folder', path: '/Photos/Family' } },
			{ label: '2025', to: { kind: 'folder', path: '/Photos/Family/2025' } },
			{ label: 'Christmas', to: { kind: 'folder', path: '/Photos/Family/2025/Christmas' } },
		])
		expect(folderSegments('/Photos', roots)).toEqual([{ label: 'Photos', to: { kind: 'folder', path: '/Photos' } }])
	})

	// spec: LOUPE-001.41
	it('names the whole path of a folder outside every root, and a root\'s look-alike sibling', () => {
		expect(labels(folderSegments('/Photography/2026', ['/Photo', '/Photos']))).toEqual(['Photography', '2026'])
	})
})

describe('contextSegments', () => {
	// spec: LOUPE-001.41
	it('reads Library for an empty path', () => {
		expect(contextSegments([], null, LIBRARY)).toEqual([LIBRARY])
	})

	// spec: LOUPE-001.41
	it('names an active filter as the last segment', () => {
		const filter = { label: 'Filter: Rejected', to: null }
		expect(labels(contextSegments(folderSegments('/Photos/2026'), filter, LIBRARY))).toEqual(['Photos', '2026', 'Filter: Rejected'])
		expect(labels(contextSegments([], filter, LIBRARY))).toEqual(['Library', 'Filter: Rejected'])
	})

	// spec: LOUPE-001.41
	it('keeps the levels as given without a filter', () => {
		const levels = [{ label: 'Immich', to: null }, { label: 'Albums', to: null }, { label: 'Tegernsee', to: null }]
		expect(contextSegments(levels, null, LIBRARY)).toEqual(levels)
	})
})

describe('cullFilterName', () => {
	const defaults = DEFAULT_FILTERS.flags
	const withFilters = (patch: Partial<typeof DEFAULT_FILTERS>) => ({ ...DEFAULT_FILTERS, ...patch })

	// spec: LOUPE-001.41
	it('names nothing while the filters are the view\'s defaults', () => {
		expect(cullFilterName(DEFAULT_FILTERS, defaults)).toBeNull()
		expect(cullFilterName(withFilters({ flags: new Set(['picked', 'rejected', 'unflagged']) }), new Set(['picked', 'rejected', 'unflagged']))).toBeNull()
	})

	// spec: LOUPE-001.41
	it('names the chosen flags in the flag filter\'s order', () => {
		expect(cullFilterName(withFilters({ flags: new Set(['rejected']) }), defaults)).toEqual({ kind: 'flags', flags: ['rejected'] })
		expect(cullFilterName(withFilters({ flags: new Set(['unflagged', 'picked', 'rejected']) }), defaults)).toEqual({ kind: 'flags', flags: ['picked', 'unflagged', 'rejected'] })
	})

	// spec: LOUPE-001.41
	it('names a rating filter with its comparison', () => {
		expect(cullFilterName(withFilters({ rating: 3, comparison: 'at-most' }), defaults)).toEqual({ kind: 'rating', rating: 3, comparison: 'at-most' })
	})

	// spec: LOUPE-001.41
	it('counts the filters when more than one is active, or one that has no short name', () => {
		expect(cullFilterName(withFilters({ rating: 3, flags: new Set(['rejected']) }), defaults)).toEqual({ kind: 'count', count: 2 })
		expect(cullFilterName(withFilters({ colourLabels: new Set(['red']) }), defaults)).toEqual({ kind: 'count', count: 1 })
		expect(cullFilterName(withFilters({ flags: new Set() }), defaults)).toEqual({ kind: 'count', count: 1 })
	})
})

describe('cutMiddle', () => {
	// spec: LOUPE-001.41
	it('keeps the last 14 characters of a long name whole, so its end stays', () => {
		expect(cutMiddle('2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo')).toEqual({ head: '2026-07-18_Dolomiten-Hochtour-Tag-3-Ri', tail: 'fugio-Lavaredo' })
	})

	// spec: LOUPE-001.41
	it('keeps the second half of a short name, the longer half for an odd length', () => {
		expect(cutMiddle('2026')).toEqual({ head: '20', tail: '26' })
		expect(cutMiddle('Jura7')).toEqual({ head: 'Ju', tail: 'ra7' })
		expect(cutMiddle('A')).toEqual({ head: '', tail: 'A' })
		expect(cutMiddle('')).toEqual({ head: '', tail: '' })
	})

	// spec: LOUPE-001.41
	it('never splits a character that takes two code units', () => {
		expect(cutMiddle('📷📷📷')).toEqual({ head: '📷', tail: '📷📷' })
	})
})

describe('sameSegments', () => {
	// spec: LOUPE-001.41
	it('takes a new list with the same labels and places as the same path', () => {
		expect(sameSegments(folderSegments('/Photos/2026'), folderSegments('/Photos/2026'))).toBe(true)
		expect(sameSegments([LIBRARY, { label: 'Filter: Rejected', to: null }], [{ label: 'Library', to: { kind: 'library' } }, { label: 'Filter: Rejected', to: null }])).toBe(true)
		expect(sameSegments([{ label: '2014', to: { kind: 'year', year: 2014 } }], [{ label: '2014', to: { kind: 'year', year: 2014 } }])).toBe(true)
		expect(sameSegments([], [])).toBe(true)
	})

	// spec: LOUPE-001.41
	it('tells a path apart by its length, a label, or where a level leads', () => {
		expect(sameSegments(folderSegments('/Photos/2026'), folderSegments('/Photos'))).toBe(false)
		expect(sameSegments(folderSegments('/Photos/2026'), folderSegments('/Photos/2025'))).toBe(false)
		expect(sameSegments([{ label: 'A', to: { kind: 'folder', path: '/A' } }], [{ label: 'A', to: { kind: 'folder', path: '/B/A' } }])).toBe(false)
		expect(sameSegments([{ label: 'A', to: { kind: 'grid' } }], [{ label: 'A', to: null }])).toBe(false)
		expect(sameSegments([{ label: 'A', to: null }], [{ label: 'A', to: { kind: 'grid' } }])).toBe(false)
		expect(sameSegments([{ label: 'A', to: { kind: 'grid' } }], [{ label: 'A', to: { kind: 'library' } }])).toBe(false)
		expect(sameSegments([{ label: 'A', to: { kind: 'folder', path: '/A' } }], [{ label: 'A', to: { kind: 'grid' } }])).toBe(false)
		expect(sameSegments([{ label: '2014', to: { kind: 'year', year: 2014 } }], [{ label: '2014', to: { kind: 'year', year: 2015 } }])).toBe(false)
	})
})
