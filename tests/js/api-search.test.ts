// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { HttpGet } from '../../src/api/index.ts'

import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, searchPage } from '../../src/api/index.ts'

const PAGE = { matches: [{ root: '/Photos', folder: '/Photos/A', name: 'IMG_0042', files: [] }], scanned: 120, folder: '/Photos/A', nextCursor: 'c2', unreadable: [] }
const never = () => () => {}

/** A GET that answers `data`. */
const answering = (data: unknown) => vi.fn<HttpGet>(async () => ({ data }))

describe('searchPage', () => {
	// spec: SEARCH-002.6
	it('asks one page for the query, scope and cursor and answers it', async () => {
		const get = answering(PAGE)
		const signal = new AbortController().signal

		await expect(searchPage({ q: 'img', root: '/Photos', path: '/Photos/A', cursor: 'c1' }, signal, get, never)).resolves.toEqual(PAGE)
		const [url, config] = get.mock.calls[0]!
		expect(url).toMatch(/\/apps\/honeycomb\/api\/v1\/search$/)
		expect(config.params).toEqual({ q: 'img', root: '/Photos', path: '/Photos/A', cursor: 'c1' })
		expect(config.signal).toBeInstanceOf(AbortSignal)
	})

	it('leaves out the parts of a request that are not set', async () => {
		const get = answering({ ...PAGE, nextCursor: null })

		await expect(searchPage({ q: 'img', root: null, path: null, cursor: null }, new AbortController().signal, get, never)).resolves.toMatchObject({ nextCursor: null })
		expect(get.mock.calls[0]![1].params).toEqual({ q: 'img' })
	})

	// spec: SEARCH-002.8
	it.each([
		['no matches array', { ...PAGE, matches: null }],
		['no scanned count', { ...PAGE, scanned: '120' }],
		['no folder', { ...PAGE, folder: 3 }],
		['a cursor of the wrong type', { ...PAGE, nextCursor: 4 }],
		['no unreadable list', { ...PAGE, unreadable: undefined }],
		['no body', null],
	])('rejects an answer with %s', async (_, data) => {
		await expect(searchPage({ q: 'img', root: null, path: null, cursor: null }, new AbortController().signal, answering(data), never)).rejects.toThrow(ApiResponseError)
	})
})
