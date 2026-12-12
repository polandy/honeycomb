// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../src/logic/delete-queue.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { TrashRequestFile } from '../../src/logic/trash-report.ts'
import type { Job } from '../../src/shared/jobs.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useAppDeleteJob } from '../../src/app/app-delete-job.ts'
import { FLAG_FIELDS, UNDECIDED } from '../../src/logic/decision.ts'
import { serialiseQueue } from '../../src/logic/delete-queue-storage.ts'
import { createQueue } from '../../src/logic/delete-queue.ts'
import { useJobs } from '../../src/shared/jobs.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

/** Two single-file pictures of Alps. */
const PICTURES: QueuedPicture[] = [0, 1].map((id) => ({ id, folder: '/Alps', files: [{ fileId: id, etag: `e${id}` }], bytes: 1 }))
const NAMES = new Map([[0, 'IMG_0.JPG'], [1, 'IMG_1.JPG']])

/** The app's delete job over fakes that move every file, with `stored` in the browser's storage. */
function setup(stored: Record<string, string> = {}) {
	const items = new Map(Object.entries(stored))
	const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) }
	const trash = vi.fn((pictures: readonly (readonly TrashRequestFile[])[], _expect: string | null) => Promise.resolve(pictures.map((files) => files.map((file) => ({ fileId: file.fileId, result: 'trashed' as const })))))
	const removeFiles = vi.fn<(fileIds: ReadonlySet<number>) => void>()
	const refresh = vi.fn(() => Promise.resolve())
	const showRun = vi.fn()
	const jobs = useJobs()
	const deleteJob = useAppDeleteJob({ api: { trash, restore: () => Promise.resolve([]) }, now: () => 0, wait: () => Promise.resolve(), permanentDelete: () => false, announce: () => {}, storage: () => storage, user: 'alice', originalsProtected: false }, jobs)
	deleteJob.connect({ relist: () => Promise.resolve([]), removeFiles, refresh, showRun })
	return { trash, removeFiles, refresh, showRun, jobs, deleteJob, items }
}

/** A grid run's job with a row. */
function gridJob(): Job {
	return { kind: 'trash', row: () => ({ title: 'Grid run', status: 'running', done: 1, total: 2, detail: '' }), stop: vi.fn(), dismiss: vi.fn() }
}

describe('useAppDeleteJob', () => {
	it('offers the user\'s stored queue when the app opens and resumes it with the rejected expectation', async () => { // spec: DELETE-005.35
		const { trash, deleteJob, items } = setup({ 'honeycomb.deleteQueue.alice': serialiseQueue(createQueue('run-1', PICTURES)) })
		await flushPromises()
		expect(deleteJob.phase.value).toBe('paused')

		await deleteJob.resume()

		expect(trash.mock.calls.map((call) => call[1])).toEqual(['rejected', 'rejected'])
		expect(deleteJob.phase.value).toBe('done')
		expect(items.size).toBe(0)
	})

	it('sends with the rejected expectation, takes the moved files out of the cull and refreshes the folders', async () => { // spec: DELETE-005.26
		const { trash, removeFiles, refresh, deleteJob } = setup()
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		expect(trash.mock.calls.map((call) => call[1])).toEqual(['rejected', 'rejected'])
		expect(removeFiles.mock.calls.flatMap(([ids]) => [...ids])).toEqual([0, 1])
		expect(refresh).toHaveBeenCalled()
	})

	it('reads the folders once, when the run ended, not after every answer', async () => { // spec: DELETE-005.43
		const { trash, refresh, deleteJob } = setup()
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		expect(trash).toHaveBeenCalledTimes(2)
		expect(refresh).toHaveBeenCalledTimes(1)
	})

	it('turns a 429 into a wait', async () => { // spec: DELETE-005.31
		const { trash, deleteJob } = setup()
		trash.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('Too many requests'), { response: { status: 429, headers: { 'retry-after': '2' } } })))
		void deleteJob.start(PICTURES.slice(0, 1), NAMES)
		await flushPromises()
		expect(trash).toHaveBeenCalledTimes(2)
		expect(deleteJob.phase.value).toBe('done')
	})

	it('shows one trash row under Background jobs: the queue while it runs, else the grid run', async () => { // spec: DELETE-005.25
		const { jobs, deleteJob, showRun } = setup()
		const grid = gridJob()
		deleteJob.gridJobs.register(grid)
		expect(jobs.rows.value.map((row) => row.title)).toEqual(['Grid run'])
		jobs.open('trash')
		expect(showRun).toHaveBeenCalledOnce()
		jobs.stop('trash')
		expect(grid.stop).toHaveBeenCalledOnce()

		void deleteJob.start(PICTURES, NAMES)
		deleteJob.hide()
		await flushPromises()
		expect(jobs.rows.value.map((row) => row.title)).toEqual(['Moved 2 photos to trash'])
		jobs.open('trash')
		expect(deleteJob.hidden.value).toBe(false)
		expect(showRun).toHaveBeenCalledOnce()
	})

	it('fails loud when used before the app connects its parts', () => {
		const jobs = useJobs()
		const deleteJob = useAppDeleteJob({ api: { trash: () => Promise.resolve([]), restore: () => Promise.resolve([]) }, now: () => 0, wait: () => Promise.resolve(), permanentDelete: () => false, announce: () => {}, storage: () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }), user: 'alice', originalsProtected: false }, jobs)
		deleteJob.gridJobs.register(gridJob())
		expect(() => jobs.open('trash')).toThrow('The background delete is not connected')
	})

	it('leaves the photos it holds out of sidecar writes, so a move under way reports no sidecar gone', async () => { // spec: DELETE-005.26
		const { trash, deleteJob } = setup()
		trash.mockImplementationOnce(() => new Promise(() => {}))
		const written = (pictures: readonly Picture<ListingEntry>[], ..._rest: unknown[]) => Promise.resolve({ written: pictures.length, failed: [] })
		const base = { read: vi.fn(), write: vi.fn(written), writeTags: vi.fn(written) }
		const sidecars = deleteJob.sparing(base)
		const held = pictureOf(listingEntry(0, '/Alps/IMG_0.JPG'))
		const free = pictureOf(listingEntry(5, '/Alps/IMG_5.JPG'))
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		await sidecars.write([held, free], () => UNDECIDED, FLAG_FIELDS)
		await sidecars.writeTags([held, free], { added: [], removed: [] })
		expect(base.write.mock.calls[0]![0]).toEqual([free])
		expect(base.writeTags.mock.calls[0]![0]).toEqual([free])
		expect(sidecars.read).toBe(base.read)
	})

	it('refuses a second grid run job, as there is one trash row', () => {
		const { deleteJob } = setup()
		deleteJob.gridJobs.register(gridJob())
		expect(() => deleteJob.gridJobs.register(gridJob())).toThrow('A job of the kind trash is already registered')
	})

	it('takes a photo flagged other than rejected out of the queue before its flag saves', async () => { // spec: DELETE-005.28
		const { trash, deleteJob } = setup()
		let release = () => {}
		trash.mockImplementationOnce((pictures) => new Promise((resolve) => {
			release = () => resolve(pictures.map((files) => files.map((file) => ({ fileId: file.fileId, result: 'trashed' as const }))))
		}))
		const save = vi.fn((items: readonly { fileId: number, flag: string }[], _options: { keepalive: boolean }) => Promise.resolve(items.length))
		const keepingSave = deleteJob.keeping(save)
		void deleteJob.start(PICTURES, NAMES)
		await expect(keepingSave([{ fileId: 1, flag: 'picked' }, { fileId: 0, flag: 'rejected' }], { keepalive: false })).resolves.toBe(2)
		release()
		await flushPromises()
		expect(save).toHaveBeenCalledWith([{ fileId: 1, flag: 'picked' }, { fileId: 0, flag: 'rejected' }], { keepalive: false })
		expect(trash.mock.calls.flatMap(([pictures]) => pictures.flat().map((file) => file.fileId))).toEqual([0])
		expect(deleteJob.progress.value.total).toBe(1)
	})
})
