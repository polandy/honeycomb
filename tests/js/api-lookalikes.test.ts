// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiResponseError } from '../../src/api/index.ts'
import { isLookupBusy, lookupLookalikes } from '../../src/api/lookalikes.ts'

const realAdapter = axios.defaults.adapter

/** Answers every request with `data` and keeps the URL, and the timeout where asked for. */
function answer(data: unknown, timeouts: unknown[] = []): string[] {
	const sent: string[] = []
	axios.defaults.adapter = async (config) => {
		sent.push(config.url ?? '')
		timeouts.push(config.timeout)
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

describe('lookupLookalikes', () => {
	// spec: LOUPE-001.44
	it('asks for the own folder, its siblings and its parent and returns the answer', async () => {
		const given = { copies: null, similar: [{ fileId: 9 }] }
		const sent = answer(given)

		await expect(lookupLookalikes(42)).resolves.toEqual(given)

		expect(sent).toEqual([expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/photos\/42\/lookalikes\?scope=own,siblings,parent&page=[0-9a-f]{32}$/)])
	})

	// spec: LOUPE-005.28
	it('names the same page in every request, so the server ends its older look-up', async () => {
		const sent = answer({ copies: null, similar: [] })

		await lookupLookalikes(42)
		await lookupLookalikes(43)

		const [first, second] = sent.map((url) => new URL(url, 'https://cloud.example').searchParams.get('page'))
		expect(first).toMatch(/^[0-9a-f]{32}$/)
		expect(second).toBe(first)
	})

	// spec: LOUPE-005.30
	it('gives a request without an answer up after 2 minutes', async () => {
		const timeouts: unknown[] = []
		answer({ copies: null, similar: [] }, timeouts)

		await lookupLookalikes(42)

		expect(timeouts).toEqual([120_000])
	})

	// spec: LOUPE-005.29
	it('tells a look-up the server turned away from one that failed', () => {
		expect(isLookupBusy({ response: { status: 409, data: { error: 'busy' } } })).toBe(true)
		expect(isLookupBusy({ response: { status: 500, data: { error: 'internal' } } })).toBe(false)
		expect(isLookupBusy(new Error('Network Error'))).toBe(false)
	})

	// spec: LOUPE-001.44
	it('rejects an answer without its groups', async () => {
		answer({ nonsense: true })

		await expect(lookupLookalikes(42)).rejects.toThrow(ApiResponseError)
	})
})
