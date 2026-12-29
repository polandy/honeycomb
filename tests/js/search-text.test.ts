// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SearchStatusInput } from '../../src/search/search-text.ts'

import { describe, expect, it } from 'vitest'
import { foundCountText, quarterText, reasonText, searchStatus, tailText } from '../../src/search/search-text.ts'

const RUNNING: SearchStatusInput = { state: 'running', query: 'img', scanned: 12_400, total: 48_000, approximate: false, photos: 37, folders: 2, elapsedMs: 0, folder: '/Photos/2026/B', unreadable: [] }

describe('foundCountText', () => {
	// spec: SEARCH-003.18
	it('counts the found photos, and those shown while a filter hides some', () => {
		expect(foundCountText(1_234, null)).toBe('1,234 found photos')
		expect(foundCountText(1, null)).toBe('1 found photo')
		expect(foundCountText(0, null)).toBe('0 found photos')
		expect(foundCountText(52, 3)).toBe('3 of 52 found photos shown')
		expect(foundCountText(1, 0)).toBe('0 of 1 found photo shown')
	})
})

describe('searchStatus', () => {
	// spec: SEARCH-002.1
	it('reads the running line with both counts, what was found and the folder of the last page', () => {
		expect(searchStatus(RUNNING)).toEqual({ first: 'Searching 12,400 of 48,000 photos… · 37 photos and 2 folders found', second: 'in /Photos/2026/B', percent: 26 })
	})

	it('says no matches yet, a single photo or folder, and no folder before the first page', () => {
		expect(searchStatus({ ...RUNNING, scanned: 0, photos: 0, folders: 0, folder: '' })).toEqual({ first: 'Searching 0 of 48,000 photos… · no matches yet', second: '', percent: 0 })
		expect(searchStatus({ ...RUNNING, photos: 1, folders: 0 }).first).toBe('Searching 12,400 of 48,000 photos… · 1 photo found')
		expect(searchStatus({ ...RUNNING, photos: 0, folders: 1 }).first).toBe('Searching 12,400 of 48,000 photos… · 1 folder found')
		expect(searchStatus({ ...RUNNING, scanned: 1, total: 1, photos: 0, folders: 0 }).first).toBe('Searching 1 of 1 photo… · no matches yet')
	})

	// spec: SEARCH-002.2
	it('puts "~" before the total while a root is scanning', () => {
		expect(searchStatus({ ...RUNNING, approximate: true }).first).toBe('Searching 12,400 of ~48,000 photos… · 37 photos and 2 folders found')
	})

	it('fills nothing for a total of 0 and never more than the whole bar', () => {
		expect(searchStatus({ ...RUNNING, total: 0 }).percent).toBe(0)
		expect(searchStatus({ ...RUNNING, scanned: 50_000 }).percent).toBe(100)
	})

	// spec: SEARCH-002.3
	it('reads the finished line with what was found and the time, the bar full', () => {
		expect(searchStatus({ ...RUNNING, state: 'done', photos: 52, folders: 3, elapsedMs: 1_840 })).toEqual({ first: 'Search finished · 52 photos and 3 folders · 1.8 s', second: '', percent: 100 })
	})

	// spec: SEARCH-002.4
	it('says nothing matches the query when a run found nothing', () => {
		expect(searchStatus({ ...RUNNING, state: 'done', query: 'xyzzy', photos: 0, folders: 0 }).first).toBe('Search finished · nothing matches “xyzzy”')
	})

	// spec: SEARCH-002.5
	it('reads the stopped line with what was searched and found, the bar where it stopped', () => {
		expect(searchStatus({ ...RUNNING, state: 'stopped', photos: 35 })).toEqual({ first: 'Stopped · searched 12,400 of 48,000 photos · 37 found', second: '', percent: 26 })
	})

	// spec: SEARCH-002.7
	it('reads the partial line and names the unreadable folders on the second', () => {
		const unreadable = [{ path: '/Photos/NAS', reason: 'unavailable' }, { path: '/Photos/Old', reason: 'not-readable' }]

		expect(searchStatus({ ...RUNNING, state: 'partial', photos: 791, folders: 0, unreadable })).toEqual({ first: 'Search finished · 791 photos · 2 folders could not be read', second: '/Photos/NAS, /Photos/Old', percent: 100 })
		expect(searchStatus({ ...RUNNING, state: 'partial', photos: 0, folders: 0, unreadable: unreadable.slice(1) }).first).toBe('Search finished · nothing · 1 folder could not be read')
	})

	// spec: SEARCH-002.8
	it('reads the failed line, the bar where it failed', () => {
		expect(searchStatus({ ...RUNNING, state: 'failed' })).toEqual({ first: 'Could not search: the server did not answer', second: '', percent: 26 })
	})

	// spec: SEARCH-002.9
	it('reads the capped line, the bar full', () => {
		expect(searchStatus({ ...RUNNING, state: 'capped', photos: 2_000 })).toEqual({ first: 'Showing the first 2,000 photos · type more letters to narrow the search', second: '', percent: 100 })
	})

	it('reads nothing while idle', () => {
		expect(searchStatus({ ...RUNNING, state: 'idle' })).toEqual({ first: '', second: '', percent: 0 })
	})
})

describe('quarterText', () => {
	// spec: SEARCH-002.13
	it('says the quarter reached and what was found', () => {
		expect(quarterText(50, 3, 0)).toBe('50 % searched · 3 photos found')
	})
})

describe('reasonText', () => {
	// spec: SEARCH-002.7
	it('words why a folder could not be read', () => {
		expect([reasonText('unavailable'), reasonText('not-readable'), reasonText('other')]).toEqual(['Storage not available', 'No permission to read it', 'Could not be read'])
	})
})

describe('tailText', () => {
	// spec: SEARCH-003.13
	it('says below the last result how the list ends, for each state of the run', () => {
		expect(tailText('running')).toBe('Still searching. You can scroll, open and decide meanwhile.')
		expect(tailText('done')).toBe('End of the results')
		expect(tailText('partial')).toBe('End of the results · some folders could not be read')
		expect(tailText('stopped')).toBe('The search is not complete')
		expect(tailText('failed')).toBe('The search is not complete')
		expect(tailText('capped')).toBe('Only the first 2,000 photos are shown. Type more letters to narrow the search.')
	})

	it('says nothing before a run', () => {
		expect(tailText('idle')).toBe('')
	})
})
