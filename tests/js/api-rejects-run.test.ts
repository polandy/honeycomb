// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiResponseError } from '../../src/api/core.ts'
import { rejectsRunApi } from '../../src/api/rejects-run.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const URL = '/index.php/apps/honeycomb/api/v1/library/rejects/run'
const PICTURE = { id: 1, folder: '/P', files: [{ fileId: 1, etag: 'e1' }], bytes: 5 }
const RUN = { id: 'run-1', state: 'running', total: 1, answered: 1, reason: null, answers: [{ id: 1, files: [{ fileId: 1, result: 'trashed' }] }] }

beforeEach(() => {
	vi.mocked(axios.get).mockReset()
	vi.mocked(axios.post).mockReset()
})

describe('rejectsRunApi', () => {
	// spec: DELETE-005.44
	it('starts the run with each picture\'s files and ETags only', async () => {
		const full = { ...RUN, pictures: [PICTURE], queued: [1] }
		vi.mocked(axios.post).mockResolvedValue({ data: { run: full } })

		await expect(rejectsRunApi.start([{ ...PICTURE, files: [{ fileId: 1, etag: 'e1', permanent: true }] }])).resolves.toEqual(full)
		expect(axios.post).toHaveBeenCalledWith(URL, { pictures: [{ id: 1, folder: '/P', bytes: 5, files: [{ fileId: 1, etag: 'e1' }] }] })
	})

	// spec: DELETE-005.46
	it('reads the run from a cursor, in full on request, and answers null without one', async () => {
		vi.mocked(axios.get).mockResolvedValueOnce({ data: { run: RUN } }).mockResolvedValueOnce({ data: { run: null } })

		await expect(rejectsRunApi.status(3, true)).resolves.toEqual(RUN)
		await expect(rejectsRunApi.status(0, false)).resolves.toBeNull()
		expect(vi.mocked(axios.get).mock.calls).toEqual([[URL, { params: { after: 3, full: 1 } }], [URL, { params: { after: 0, full: 0 } }]])
	})

	// spec: DELETE-005.45, DELETE-005.12, DELETE-005.29, DELETE-005.14
	it('steps, stops, retries and confirms files for good from the cursor', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { run: RUN } })

		await rejectsRunApi.step(1)
		await rejectsRunApi.stop(2)
		await rejectsRunApi.retry(3)
		await rejectsRunApi.permanent([7], 4)

		expect(vi.mocked(axios.post).mock.calls).toEqual([
			[`${URL}/step`, { after: 1 }],
			[`${URL}/stop`, { after: 2 }],
			[`${URL}/retry`, { after: 3 }],
			[`${URL}/permanent`, { fileIds: [7], after: 4 }],
		])
	})

	// spec: DELETE-005.46
	it('forgets an ended run', async () => {
		vi.mocked(axios.delete).mockResolvedValue({ data: {} })

		await rejectsRunApi.dismiss()

		expect(axios.delete).toHaveBeenCalledWith(URL)
	})

	// spec: DELETE-005.44
	it.each([
		['no run key', {}],
		['an unknown state', { run: { ...RUN, state: 'paused' } }],
		['a text count', { run: { ...RUN, total: '1' } }],
		['a numeric reason', { run: { ...RUN, reason: 3 } }],
		['an answer without files', { run: { ...RUN, answers: [{ id: 1 }] } }],
		['a file without its result', { run: { ...RUN, answers: [{ id: 1, files: [{ fileId: 1 }] }] } }],
		['a picture without its ETag', { run: { ...RUN, pictures: [{ ...PICTURE, files: [{ fileId: 1 }] }] } }],
		['a picture without its bytes', { run: { ...RUN, pictures: [{ id: 1, folder: '/P', files: [] }] } }],
		['a text queued id', { run: { ...RUN, queued: ['1'] } }],
	])('refuses an answer with %s', async (_, data) => {
		vi.mocked(axios.get).mockResolvedValue({ data })

		await expect(rejectsRunApi.status(0, true)).rejects.toThrow(new ApiResponseError('The delete run came without its state, counts and answers; check the server\'s version.'))
	})

	// spec: DELETE-005.46
	it('takes a stopped run with a reason and an empty queue', async () => {
		const stopped = { ...RUN, state: 'stopped', reason: 'protected', pictures: [], queued: [] }
		vi.mocked(axios.get).mockResolvedValue({ data: { run: stopped } })

		await expect(rejectsRunApi.status(0, true)).resolves.toEqual(stopped)
	})
})
