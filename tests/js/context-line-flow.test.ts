// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { immichContext } from '../../src/immich/immich-context-line.ts'
import { cullContext } from '../../src/loupe/context-line-flow.ts'

const BASE = { paths: ['/Photos/2026/Lavaredo'], roots: ['/Photos'], filter: null, done: null, results: null } as const
const labels = (context: ReturnType<typeof cullContext>) => context.segments.map((segment) => segment.label)

describe('cullContext', () => {
	// spec: LOUPE-001.41
	it('names the open folder from its library root', () => {
		expect(labels(cullContext(BASE))).toEqual(['Photos', '2026', 'Lavaredo'])
	})

	// spec: LOUPE-001.41
	it('reads Library for a set of several folders, leading to Folders', () => {
		expect(cullContext({ ...BASE, paths: ['/A', '/B'] }).segments).toEqual([{ label: 'Library', to: { kind: 'library' } }])
		expect(labels(cullContext({ ...BASE, paths: [] }))).toEqual(['Library'])
	})

	// spec: LOUPE-001.41
	it('names the flags, the rating or the number of filters as the last segment, leading to the grid', () => {
		expect(cullContext({ ...BASE, filter: { kind: 'flags', flags: ['picked', 'rejected'] } }).segments.at(-1)).toEqual({ label: 'Filter: Picked, Rejected', to: { kind: 'grid' } })
		expect(labels(cullContext({ ...BASE, filter: { kind: 'flags', flags: ['unflagged'] } })).at(-1)).toBe('Filter: Unflagged')
		expect(labels(cullContext({ ...BASE, filter: { kind: 'rating', rating: 3, comparison: 'at-least' } })).at(-1)).toBe('Filter: ≥ 3★')
		expect(labels(cullContext({ ...BASE, filter: { kind: 'count', count: 2 } })).at(-1)).toBe('Filters (2)')
	})

	// spec: LOUPE-001.41
	it('shows the folder Done only when marked done, Open for open or complete, none without a state', () => {
		expect(cullContext({ ...BASE, done: 'done' }).state).toBe('done')
		expect(cullContext({ ...BASE, done: 'complete' }).state).toBe('open')
		expect(cullContext({ ...BASE, done: 'open' }).state).toBe('open')
		expect(cullContext(BASE).state).toBeNull()
	})

	// spec: LOUPE-001.41
	it('starts over the results with the query, leading back to them, then the result\'s folder', () => {
		const context = cullContext({ ...BASE, done: 'open', results: { query: 'dolo', folder: '/Photos/2025/Jura' } })

		expect(context.segments[0]).toEqual({ label: 'Results “dolo”', to: { kind: 'grid' } })
		expect(labels(context)).toEqual(['Results “dolo”', 'Photos', '2025', 'Jura'])
		expect(context.state).toBeNull()
	})
})

describe('immichContext', () => {
	// spec: LOUPE-001.41
	it('names the album under Albums, Immich leading to the library', () => {
		expect(immichContext({ kind: 'month', year: 2014, month: 7 }, 'Tegernsee')).toEqual({
			segments: [{ label: 'Immich', to: { kind: 'library' } }, { label: 'Albums', to: null }, { label: 'Tegernsee', to: { kind: 'grid' } }],
			state: null,
		})
	})

	// spec: LOUPE-001.41
	it('names the year and the month of the time filter, the year leading to the year', () => {
		const context = immichContext({ kind: 'month', year: 2014, month: 7 }, null)

		expect(context.segments.slice(0, 2)).toEqual([{ label: 'Immich', to: { kind: 'library' } }, { label: '2014', to: { kind: 'year', year: 2014 } }])
		expect(context.segments[2]).toMatchObject({ to: { kind: 'grid' } })
		expect(context.segments[2]!.label).toContain('2014')
		expect(context.state).toBeNull()
	})

	// spec: LOUPE-001.41
	it('names a year or the last 7 days alone, and the whole library as Immich only', () => {
		expect(immichContext({ kind: 'year', year: 2014 }, null).segments).toEqual([{ label: 'Immich', to: { kind: 'library' } }, { label: '2014', to: { kind: 'grid' } }])
		expect(immichContext({ kind: 'last-7-days' }, null).segments.map((segment) => segment.label)).toEqual(['Immich', 'Last 7 days'])
		expect(immichContext({ kind: 'all' }, null).segments).toEqual([{ label: 'Immich', to: { kind: 'grid' } }])
	})
})
