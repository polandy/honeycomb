// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchMatch, SearchPage, SearchPageRequest } from '../../src/api/search.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ApiStatusError } from '../../src/api/core.ts'
import { useSearchRun } from '../../src/search/search-run.ts'
import { logger } from '../../src/shared/logger.ts'

/** A page request the test answers by hand. */
interface Asked {
	readonly request: SearchPageRequest
	readonly signal: AbortSignal
	answer(page: Partial<SearchPage>): Promise<void>
	fail(error: unknown): Promise<void>
}

const match = (name: string, folder = '/Photos/A', root = '/Photos'): SearchMatch => ({ root, folder, name, permissions: 31, files: [] })
const matches = (count: number, folder = '/Photos/A') => Array.from({ length: count }, (_, i) => match(`IMG_${i}`, folder))

/** A run whose pages the test answers and whose clock it sets. */
function run(roots: readonly string[] = ['/Photos']) {
	const asked: Asked[] = []
	let clock = 0
	const flow = useSearchRun({
		roots: () => roots,
		now: () => clock,
		fetchPage: (request, signal) => new Promise<SearchPage>((resolve, reject) => {
			const settle = async (act: () => void) => {
				act()
				await flushPromises()
			}
			asked.push({
				request,
				signal,
				answer: (page) => settle(() => resolve({ matches: [], scanned: 0, folder: '/Photos', nextCursor: null, unreadable: [], ...page })),
				fail: (error) => settle(() => reject(error)),
			})
		}),
	})
	return { flow, asked, tick: (ms: number) => (clock += ms), last: () => asked.at(-1)! }
}

const LIBRARY = { root: null, path: null }

describe('useSearchRun', () => {
	it('is idle before a run', () => {
		const { flow, asked } = run()

		expect(flow.state.value).toBe('idle')
		expect(flow.matches.value).toEqual([])
		expect(asked).toEqual([])
	})

	// spec: SEARCH-002.1, SEARCH-002.3
	it('asks page after page with the last cursor until done, adding up scanned and matches', async () => {
		const { flow, asked, tick, last } = run()

		flow.start('img', LIBRARY)
		expect(flow.state.value).toBe('running')
		expect(last().request).toEqual({ q: 'img', root: null, path: null, cursor: null })
		await last().answer({ matches: matches(2), scanned: 100, folder: '/Photos/A', nextCursor: 'c1' })
		expect(last().request).toEqual({ q: 'img', root: null, path: null, cursor: 'c1' })
		expect([flow.scanned.value, flow.matches.value.length, flow.folder.value]).toEqual([100, 2, '/Photos/A'])
		tick(1800)
		await last().answer({ matches: [match('IMG_9', '/Photos/B')], scanned: 50, folder: '/Photos/B' })

		expect(asked).toHaveLength(2)
		expect(flow.state.value).toBe('done')
		expect([flow.scanned.value, flow.matches.value.length, flow.elapsedMs.value]).toEqual([150, 3, 1800])
	})

	// spec: SEARCH-002.5
	it('stops at once: aborts the request, asks for nothing more and keeps the results', async () => {
		const { flow, asked, last } = run()
		flow.start('img', LIBRARY)
		await last().answer({ matches: matches(37), scanned: 12_400, nextCursor: 'c1' })
		const pending = last()

		flow.stop()
		await pending.answer({ matches: matches(5), scanned: 10, nextCursor: 'c2' })

		expect(pending.signal.aborted).toBe(true)
		expect(asked).toHaveLength(2)
		expect(flow.state.value).toBe('stopped')
		expect([flow.scanned.value, flow.matches.value.length]).toEqual([12_400, 37])
	})

	// spec: SEARCH-002.6
	it('searches the rest from the cursor of the last answered page and grows the results', async () => {
		const { flow, last, tick } = run()
		flow.start('img', LIBRARY)
		await last().answer({ matches: matches(1), scanned: 10, nextCursor: 'c1' })
		tick(500)
		flow.stop()
		tick(9000)

		flow.rest()
		expect(flow.state.value).toBe('running')
		expect(last().request.cursor).toBe('c1')
		tick(300)
		await last().answer({ matches: [match('IMG_2', '/Photos/B')], scanned: 5 })

		expect(flow.matches.value.map((each) => each.name)).toEqual(['IMG_0', 'IMG_2'])
		expect(flow.state.value).toBe('done')
		expect(flow.elapsedMs.value).toBe(800)
	})

	it('does nothing on Stop, rest or Try again in a state without them', async () => {
		const { flow, asked, last } = run()
		flow.stop()
		flow.rest()
		flow.retry()
		expect(flow.state.value).toBe('idle')

		flow.start('img', LIBRARY)
		flow.rest()
		flow.retry()
		await last().answer({})
		flow.stop()
		flow.rest()

		expect(asked).toHaveLength(1)
		expect(flow.state.value).toBe('done')
	})

	// spec: SEARCH-002.7
	it('ends partial with the unreadable folders and tries exactly those again, merged at their folder\'s place', async () => {
		const { flow, asked, last } = run(['/Photos', '/Archive'])
		flow.start('img', LIBRARY)
		await last().answer({ matches: [match('A1', '/Photos/A'), match('C1', '/Photos/C'), match('X1', '/Archive/X', '/Archive')], scanned: 10, unreadable: [{ path: '/Photos/B', reason: 'unavailable' }, { path: '/Archive', reason: 'not-readable' }] })
		expect(flow.state.value).toBe('partial')
		expect(flow.unreadable.value).toEqual([{ path: '/Photos/B', reason: 'unavailable' }, { path: '/Archive', reason: 'not-readable' }])

		flow.retry()
		expect(flow.state.value).toBe('running')
		expect(flow.unreadable.value).toEqual([])
		expect(last().request).toEqual({ q: 'img', root: '/Photos', path: '/Photos/B', cursor: null })
		await last().answer({ matches: [match('B1', '/Photos/B'), match('B2', '/Photos/B/sub')], scanned: 4, nextCursor: 'b1' })
		expect(flow.matches.value.map((each) => each.name)).toEqual(['A1', 'C1', 'X1'])
		await last().answer({ scanned: 1 })
		expect(last().request).toEqual({ q: 'img', root: '/Archive', path: null, cursor: null })
		await last().answer({ matches: [match('X0', '/Archive/W', '/Archive')], scanned: 2 })

		expect(asked).toHaveLength(4)
		expect(flow.state.value).toBe('done')
		expect(flow.matches.value.map((each) => each.name)).toEqual(['A1', 'B1', 'B2', 'C1', 'X0', 'X1'])
		expect(flow.scanned.value).toBe(17)
	})

	it('tries an unreadable folder outside every root in the home folder', async () => {
		const { flow, last } = run([])
		flow.start('img', LIBRARY)
		await last().answer({ unreadable: [{ path: '/Shared/Trip', reason: 'unavailable' }] })

		flow.retry()

		expect(last().request).toEqual({ q: 'img', root: '/', path: '/Shared/Trip', cursor: null })
	})

	// spec: SEARCH-002.8
	it.each([
		['no answer', new Error('Network Error')],
		['a server error', new ApiStatusError(500, null, null)],
	])('ends failed on %s, keeps the results and asks the same cursor again', async (_, failure) => {
		const { flow, asked, last } = run()
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		flow.start('img', LIBRARY)
		await last().answer({ matches: matches(3), scanned: 30, nextCursor: 'c1' })

		await last().fail(failure)
		expect(flow.state.value).toBe('failed')
		expect(flow.matches.value).toHaveLength(3)
		expect(error).toHaveBeenCalledWith('Could not search', { error: failure })

		flow.retry()
		expect(asked).toHaveLength(3)
		expect(last().request.cursor).toBe('c1')
		await last().answer({ matches: matches(1, '/Photos/B'), scanned: 1 })
		expect(flow.state.value).toBe('done')
		expect(flow.matches.value).toHaveLength(4)
		error.mockRestore()
	})

	// spec: SEARCH-002.9
	it('stops asking at 2,000 photo results and keeps exactly the first 2,000', async () => {
		const { flow, asked, last } = run()
		flow.start('img', LIBRARY)
		await last().answer({ matches: matches(1_500), scanned: 3_000, nextCursor: 'c1' })
		await last().answer({ matches: matches(900, '/Photos/B'), scanned: 2_000, nextCursor: 'c2' })

		expect(asked).toHaveLength(2)
		expect(flow.state.value).toBe('capped')
		expect(flow.matches.value).toHaveLength(2_000)
		expect(flow.matches.value.at(-1)!.folder).toBe('/Photos/B')
	})

	// spec: SEARCH-002.10
	it('aborts the old run on a new query and keeps its results until the first new page answers', async () => {
		const { flow, last } = run()
		flow.start('dol', LIBRARY)
		await last().answer({ matches: matches(4), scanned: 40, nextCursor: 'c1' })
		const old = last()

		flow.start('dolo', { root: '/Photos', path: '/Photos/2026' })
		expect(old.signal.aborted).toBe(true)
		expect(last().request).toEqual({ q: 'dolo', root: '/Photos', path: '/Photos/2026', cursor: null })
		expect(flow.waiting.value).toBe(true)
		expect(flow.matches.value).toHaveLength(4)
		await old.answer({ matches: matches(9), scanned: 99 })
		expect(flow.matches.value).toHaveLength(4)

		await last().answer({ matches: [match('DOLO_1')], scanned: 7, nextCursor: 'd1' })
		expect(flow.waiting.value).toBe(false)
		expect(flow.matches.value.map((each) => each.name)).toEqual(['DOLO_1'])
		expect(flow.scanned.value).toBe(7)
	})

	it('drops the old results when a new run is stopped before its first page', async () => {
		const { flow, last } = run()
		flow.start('dol', LIBRARY)
		await last().answer({ matches: matches(4), scanned: 40 })
		flow.start('dolo', LIBRARY)

		flow.stop()

		expect(flow.waiting.value).toBe(false)
		expect(flow.matches.value).toEqual([])
		expect(flow.state.value).toBe('stopped')
	})

	it('ignores the failure of an aborted request', async () => {
		const { flow, last } = run()
		flow.start('dol', LIBRARY)
		const old = last()
		flow.start('dolo', LIBRARY)

		await old.fail(new DOMException('aborted', 'AbortError'))

		expect(flow.state.value).toBe('running')
	})

	it('cancels a run: aborts it and goes idle, keeping the results', async () => {
		const { flow, last } = run()
		flow.start('dol', LIBRARY)
		await last().answer({ matches: matches(2), nextCursor: 'c1' })
		const pending = last()

		flow.cancel()

		expect(pending.signal.aborted).toBe(true)
		expect(flow.state.value).toBe('idle')
		expect(flow.matches.value).toHaveLength(2)
	})

	it('counts a serial up on every start, rest and Try again', async () => {
		const { flow, last } = run()
		flow.start('img', LIBRARY)
		flow.stop()
		flow.rest()
		await last().fail(new Error('down'))
		flow.retry()

		expect(flow.serial.value).toBe(3)
	})
})
