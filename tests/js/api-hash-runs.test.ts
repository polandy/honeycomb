// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listHashRuns, queueHashRuns } from '../../src/api/hash-runs.ts'
import { ApiResponseError } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const RUN = { path: '/Photos', status: 'running', found: 10, hashed: 4, failed: 1, listed: false, reason: null, failedPaths: ['/Photos/x.jpg'], updatedAt: 1_700_000_000 }

beforeEach(() => {
	vi.clearAllMocks()
})

describe('listHashRuns', () => {
	// spec: SERIES-011.10
	it('answers the runs of the user', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { runs: [RUN] } })

		await expect(listHashRuns()).resolves.toEqual([RUN])

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/visual-hashes/runs')
	})

	it.each([
		['no runs array', {}],
		['an unknown status', { runs: [{ ...RUN, status: 'sleeping' }] }],
		['a count that is no number', { runs: [{ ...RUN, hashed: '4' }] }],
		['a reason that is no string', { runs: [{ ...RUN, reason: 7 }] }],
		['failed paths that are no strings', { runs: [{ ...RUN, failedPaths: [1] }] }],
		['a run that is no object', { runs: [null] }],
	])('rejects an answer with %s', async (_name, data) => {
		vi.mocked(axios.get).mockResolvedValue({ data })

		await expect(listHashRuns()).rejects.toThrow(ApiResponseError)
	})
})

describe('queueHashRuns', () => {
	// spec: SERIES-011.11
	it('posts the folders and answers the runs', async () => {
		const pending = { ...RUN, status: 'pending', found: 0, hashed: 0, failed: 0, failedPaths: [] }
		vi.mocked(axios.post).mockResolvedValue({ data: { runs: [pending] } })

		await expect(queueHashRuns(['/Photos'])).resolves.toEqual([pending])

		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/visual-hashes/runs', { paths: ['/Photos'] })
	})

	it('rejects an answer without runs', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { queued: true } })

		await expect(queueHashRuns(['/Photos'])).rejects.toThrow(ApiResponseError)
	})
})
