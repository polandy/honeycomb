// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { ApiResponseError } from '../../src/api/core.ts'
import { rejectsRunApiOver } from '../../src/api/rejects-run.ts'

const URL = '/apps/honeycomb/api/v1/library/rejects/run'
const PICTURE = { id: 1, folder: '/P', files: [{ fileId: 1, etag: 'e1' }], bytes: 5 }
const RUN = { id: 'run-1', state: 'running', total: 1, answered: 1, reason: null, answers: [{ id: 1, files: [{ fileId: 1, result: 'trashed' }] }] }

/** A fake HTTP seam that answers `bodies` in turn and records each call. */
function httpAnswering(...bodies: unknown[]) {
	const calls: unknown[][] = []
	const next = async (...call: unknown[]) => {
		calls.push(call)
		return bodies.length > 1 ? bodies.shift() : bodies[0]
	}
	const api = rejectsRunApiOver({ get: next, post: next, delete: async (url) => void (await next(url)) })
	return { api, calls }
}

describe('rejectsRunApiOver', () => {
	// spec: DELETE-005.44
	it('starts the run with each picture\'s files and ETags only', async () => {
		const full = { ...RUN, pictures: [PICTURE], queued: [1] }
		const { api, calls } = httpAnswering({ run: full })

		await expect(api.start([{ ...PICTURE, files: [{ fileId: 1, etag: 'e1', permanent: true }] }])).resolves.toEqual(full)
		expect(calls).toEqual([[URL, { pictures: [{ id: 1, folder: '/P', bytes: 5, files: [{ fileId: 1, etag: 'e1' }] }] }]])
	})

	// spec: DELETE-006.11
	it('sends the JPEG a RAW picture keeps', async () => {
		const { api, calls } = httpAnswering({ run: RUN })

		await api.start([{ ...PICTURE, keep: [2] }])

		expect(calls).toEqual([[URL, { pictures: [{ id: 1, folder: '/P', bytes: 5, files: [{ fileId: 1, etag: 'e1' }], keep: [2] }] }]])
	})

	// spec: DELETE-001.27, DELETE-002.49
	it('sends a RAW\'s subfolder names and the flag a chosen photo showed', async () => {
		const { api, calls } = httpAnswering({ run: RUN })

		await api.start([{ ...PICTURE, keep: [2], subfolders: ['RAW', 'JPEG'] }, { ...PICTURE, id: 3, flag: 'picked' }])

		const sent = { folder: '/P', bytes: 5, files: [{ fileId: 1, etag: 'e1' }] }
		expect(calls).toEqual([[URL, { pictures: [{ id: 1, ...sent, keep: [2], subfolders: ['RAW', 'JPEG'] }, { id: 3, ...sent, flag: 'picked' }] }]])
	})

	// spec: DELETE-005.53
	it('adds a later part of the start to the run by its id', async () => {
		const { api, calls } = httpAnswering({ run: RUN })

		await expect(api.add([PICTURE], 'run-1')).resolves.toEqual(RUN)
		expect(calls).toEqual([[URL, { pictures: [{ id: 1, folder: '/P', bytes: 5, files: [{ fileId: 1, etag: 'e1' }] }], runId: 'run-1' }]])
	})

	// spec: DELETE-005.46
	it('reads the run from a cursor, in full on request, and answers null without one', async () => {
		const { api, calls } = httpAnswering({ run: RUN }, { run: null })

		await expect(api.status(3, true)).resolves.toEqual(RUN)
		await expect(api.status(0, false)).resolves.toBeNull()
		expect(calls).toEqual([[URL, { after: 3, full: 1 }], [URL, { after: 0, full: 0 }]])
	})

	// spec: DELETE-005.45, DELETE-005.12, DELETE-005.29, DELETE-005.14
	it('steps, stops, retries and confirms files for good from the cursor', async () => {
		const { api, calls } = httpAnswering({ run: RUN })

		await api.step(1)
		await api.stop(2)
		await api.retry(3)
		await api.permanent([7], 4)

		expect(calls).toEqual([
			[`${URL}/step`, { after: 1 }],
			[`${URL}/stop`, { after: 2 }],
			[`${URL}/retry`, { after: 3 }],
			[`${URL}/permanent`, { fileIds: [7], after: 4 }],
		])
	})

	// spec: DELETE-005.46
	it('forgets an ended run', async () => {
		const { api, calls } = httpAnswering(undefined)

		await api.dismiss()

		expect(calls).toEqual([[URL]])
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
		const { api } = httpAnswering(data)

		await expect(api.status(0, true)).rejects.toThrow(new ApiResponseError('The delete run came without its state, counts and answers; check the server\'s version.'))
	})

	// spec: DELETE-005.46
	it('takes a stopped run with a reason and an empty queue', async () => {
		const stopped = { ...RUN, state: 'stopped', reason: 'protected', pictures: [], queued: [] }
		const { api } = httpAnswering({ run: stopped })

		await expect(api.status(0, true)).resolves.toEqual(stopped)
	})
})
