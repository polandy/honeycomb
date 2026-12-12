// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { listHashRuns, queueHashRuns } from '../../src/api/hash-runs.ts'
import { ApiResponseError } from '../../src/api/index.ts'

const realAdapter = axios.defaults.adapter
const RUN = { path: '/Photos', status: 'running', found: 10, hashed: 4, failed: 1, listed: false, reason: null, failedPaths: ['/Photos/x.jpg'], updatedAt: 1_700_000_000 }

/** Answers every request with `data` through a fake transport, and keeps what was sent. */
function answer(data: unknown): { method: string | undefined, url: string | undefined, body: unknown }[] {
	const sent: { method: string | undefined, url: string | undefined, body: unknown }[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ method: config.method, url: config.url, body: typeof config.data === 'string' ? JSON.parse(config.data) as unknown : undefined })
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

describe('listHashRuns', () => {
	// spec: SERIES-011.10
	it('answers the runs of the user', async () => {
		const sent = answer({ runs: [RUN] })

		await expect(listHashRuns()).resolves.toEqual([RUN])

		expect(sent).toEqual([{ method: 'get', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/visual-hashes\/runs$/), body: undefined }])
	})

	it.each([
		['no runs array', {}],
		['an unknown status', { runs: [{ ...RUN, status: 'sleeping' }] }],
		['a count that is no number', { runs: [{ ...RUN, hashed: '4' }] }],
		['a reason that is no string', { runs: [{ ...RUN, reason: 7 }] }],
		['failed paths that are no strings', { runs: [{ ...RUN, failedPaths: [1] }] }],
		['a run that is no object', { runs: [null] }],
	])('rejects an answer with %s', async (_name, data) => {
		answer(data)

		await expect(listHashRuns()).rejects.toThrow(ApiResponseError)
	})
})

describe('queueHashRuns', () => {
	// spec: SERIES-011.11
	it('posts the folders and answers the runs', async () => {
		const pending = { ...RUN, status: 'pending', found: 0, hashed: 0, failed: 0, failedPaths: [] }
		const sent = answer({ runs: [pending] })

		await expect(queueHashRuns(['/Photos'])).resolves.toEqual([pending])

		expect(sent).toEqual([{ method: 'post', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/visual-hashes\/runs$/), body: { paths: ['/Photos'] } }])
	})

	it('rejects an answer without runs', async () => {
		answer({ queued: true })

		await expect(queueHashRuns(['/Photos'])).rejects.toThrow(ApiResponseError)
	})
})
