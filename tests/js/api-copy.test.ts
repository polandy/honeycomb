// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, copyApiOver, CopyRefusedError } from '../../src/api/index.ts'

const JOB = {
	id: 3,
	state: 'running',
	reason: null,
	target: '/Sorted',
	what: 'whole',
	conflict: 'suffix',
	writeDecisions: false,
	total: 2,
	counts: { pending: 1, copied: 1, skipped: 0, failed: 0, undone: 0 },
	halfCopy: false,
	photos: [{ pictureId: 7, result: 'copied', files: [{ fileId: 7, name: 'A.RAF', result: 'copied', newFileId: 9, path: '/Sorted/A.RAF', replaced: false }] }],
	createdAt: 1,
	updatedAt: 2,
}
const PICTURES = [{ files: [{ fileId: 7, etag: 'e', kind: 'raw' as const }] }]
const START = { target: '/', what: 'raw' as const, conflict: 'skip' as const, permanent: false, pictures: PICTURES }
const refused = (status: number, data: unknown) => ({ response: { status, data } })

/** The api over an http that answers `answer`. */
function apiOf(answer: unknown) {
	const http = { get: vi.fn(() => Promise.resolve(answer)), post: vi.fn(() => Promise.resolve(answer)) }
	return { http, api: copyApiOver(http) }
}

describe('the copy api', () => {
	// spec: MOVE-006.1
	it('probes a target with its mode and photos', async () => {
		const probe = { target: '/Sorted', writable: true, freeBytes: null, neededBytes: 5, fits: true, inLibrary: false, existing: ['A.RAF'], notPermitted: 0 }
		const { api, http } = apiOf(probe)

		expect(await api.probe('/Sorted', 'whole', PICTURES)).toEqual(probe)
		expect(http.post).toHaveBeenCalledWith('/apps/honeycomb/api/v1/copy/plan', { target: '/Sorted', what: 'whole', pictures: PICTURES })
	})
	// spec: MOVE-006.1
	it('refuses a probe answer without writable and the taken names', async () => {
		const { notPermitted: _, ...older } = { target: '/Sorted', writable: true, freeBytes: null, neededBytes: 5, fits: true, inLibrary: false, existing: [], notPermitted: 0 }
		await expect(apiOf(older).api.probe('/Sorted', 'whole', PICTURES)).rejects.toBeInstanceOf(ApiResponseError)
		await expect(apiOf({ target: '/Sorted' }).api.probe('/Sorted', 'whole', PICTURES)).rejects.toBeInstanceOf(ApiResponseError)
	})
	// spec: MOVE-006.5
	it('starts a job with Write decisions off and answers it', async () => {
		const { api, http } = apiOf(JOB)

		expect(await api.start({ ...START, conflict: 'suffix' })).toEqual(JOB)
		expect(http.post).toHaveBeenCalledWith('/apps/honeycomb/api/v1/copy/jobs', { ...START, conflict: 'suffix', writeDecisions: false })
	})
	// spec: MOVE-006.42
	it('refuses a job that does not say whether a half copy is left', async () => {
		await expect(apiOf({ ...JOB, halfCopy: undefined }).api.get(3)).rejects.toBeInstanceOf(ApiResponseError)
	})
	// spec: MOVE-006.20
	it('lists the jobs newest first and reads one by id', async () => {
		expect(await apiOf({ jobs: [JOB] }).api.list()).toEqual([JOB])
		const { api, http } = apiOf(JOB)

		expect(await api.get(3)).toEqual(JOB)
		expect(http.get).toHaveBeenCalledWith('/apps/honeycomb/api/v1/copy/jobs/3')
		await expect(apiOf({ jobs: 'none' }).api.list()).rejects.toBeInstanceOf(ApiResponseError)
	})
	// spec: MOVE-006.16
	it('stops and undoes a job', async () => {
		const { api, http } = apiOf({ ...JOB, state: 'stopping' })

		expect((await api.stop(3)).state).toBe('stopping')
		expect(http.post).toHaveBeenLastCalledWith('/apps/honeycomb/api/v1/copy/jobs/3/stop')
		await api.undo(3)
		expect(http.post).toHaveBeenLastCalledWith('/apps/honeycomb/api/v1/copy/jobs/3/undo')
	})
	// spec: MOVE-006.17
	it.each(['quota', 'folder-not-writable', 'folder-not-found', 'trash-bin-disabled', 'protected', 'job-running'])('names the refusal %s', async (code) => {
		const http = { get: vi.fn(), post: vi.fn(() => Promise.reject(refused(403, { error: code }))) }
		const api = copyApiOver(http)

		await expect(api.start(START)).rejects.toEqual(expect.objectContaining({ code }))
		await expect(api.start(START)).rejects.toBeInstanceOf(CopyRefusedError)
		await expect(api.probe('/', 'raw', PICTURES)).rejects.toBeInstanceOf(CopyRefusedError)
		await expect(api.undo(3)).rejects.toBeInstanceOf(CopyRefusedError)
	})
	// spec: MOVE-006.20
	it('lets a failure without a code through, and refuses a job answer of no known state', async () => {
		const down = refused(500, '')
		const http = { get: vi.fn(), post: vi.fn(() => Promise.reject(down)) }
		await expect(copyApiOver(http).stop(3)).rejects.toBe(down)

		await expect(apiOf({ ...JOB, state: 'weird' }).api.get(3)).rejects.toBeInstanceOf(ApiResponseError)
	})
})
