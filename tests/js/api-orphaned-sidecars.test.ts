// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addToOrphanedTrashJob, ApiResponseError, dismissOrphanedTrashJob, listOrphanedSidecars, orphanedTrashJobStatus, runOrphanedTrashJob, startOrphanedTrashJob, stopOrphanedTrashJob } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const SIDECAR = { fileId: 9, etag: 'etag-9', path: '/Photos/IMG_1.CR2.xmp', size: 4096 }

beforeEach(() => {
	vi.clearAllMocks()
})

describe('listOrphanedSidecars', () => {
	// spec: XMP-009.3, APP-004.3
	it('asks for a page of orphaned sidecars below a folder after a cursor', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { sidecars: [SIDECAR], nextCursor: '/2024' } })

		await expect(listOrphanedSidecars('/Photos', '/2023')).resolves.toEqual({ sidecars: [SIDECAR], nextCursor: '/2024' })

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/sidecars/orphaned', { params: { path: '/Photos', cursor: '/2023' } })
	})

	// spec: XMP-009.3, APP-004.3
	it('rejects a page without sidecars or cursor', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { sidecars: [{ fileId: 9 }], nextCursor: null } })

		await expect(listOrphanedSidecars('/Photos', '')).rejects.toThrow(ApiResponseError)
	})
})

const RUNNING = { path: '/Photos', state: 'running', total: 1, answered: 0, trashed: 0, freed: 0 }
const JOB_URL = '/index.php/apps/honeycomb/api/v1/sidecars/orphaned/job'

describe('the orphaned-sidecar trash job', () => {
	// spec: XMP-009.25
	it('starts the job with the folder and each sidecar\'s id, etag, path and size, and answers its state', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { job: RUNNING } })

		await expect(startOrphanedTrashJob('/Photos', [{ ...SIDECAR, extra: true } as typeof SIDECAR])).resolves.toEqual(RUNNING)

		expect(axios.post).toHaveBeenCalledWith(JOB_URL, { path: '/Photos', sidecars: [SIDECAR] })
	})

	// spec: XMP-009.25
	it('adds a later part of the start to the job of its folder', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { job: RUNNING } })

		await expect(addToOrphanedTrashJob('/Photos', [SIDECAR])).resolves.toEqual(RUNNING)

		expect(axios.post).toHaveBeenCalledWith(JOB_URL, { path: '/Photos', sidecars: [SIDECAR], part: true })
	})

	// spec: XMP-009.26, XMP-009.28, XMP-009.29
	it('runs, reads, stops and dismisses the job at its routes', async () => {
		const ended = { ...RUNNING, state: 'stopped', skipped: [{ ...SIDECAR, result: 'locked' }], left: [] }
		vi.mocked(axios.post).mockResolvedValue({ data: { job: ended } })
		vi.mocked(axios.get).mockResolvedValue({ data: { job: null } })

		await expect(runOrphanedTrashJob()).resolves.toEqual(ended)
		await expect(stopOrphanedTrashJob()).resolves.toEqual(ended)
		await expect(orphanedTrashJobStatus()).resolves.toBeNull()
		await dismissOrphanedTrashJob()

		expect(vi.mocked(axios.post).mock.calls.map(([url]) => url)).toEqual([`${JOB_URL}/run`, `${JOB_URL}/stop`])
		expect(axios.get).toHaveBeenCalledWith(JOB_URL)
		expect(axios.delete).toHaveBeenCalledWith(JOB_URL)
	})

	// spec: XMP-009.29
	it.each([
		['no object', null],
		['no job field', {}],
		['an unknown state', { job: { ...RUNNING, state: 'paused' } }],
		['a count missing', { job: { ...RUNNING, trashed: undefined } }],
		['a skipped sidecar without its result', { job: { ...RUNNING, state: 'done', skipped: [SIDECAR], left: [] } }],
		['a left entry that is no sidecar', { job: { ...RUNNING, state: 'done', skipped: [], left: [{ fileId: 1 }] } }],
	])('rejects an answer with %s', async (_case, data) => {
		vi.mocked(axios.get).mockResolvedValue({ data })

		await expect(orphanedTrashJobStatus()).rejects.toThrow(ApiResponseError)
	})
})
