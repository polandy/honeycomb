// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../src/logic/delete-queue.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { SidecarWrites } from '../../src/logic/sidecar-writes.ts'
import type { TrashResponseFile } from '../../src/logic/trash-report.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useAppDeleteJob } from '../../src/app/app-delete-job.ts'
import { FLAG_FIELDS, UNDECIDED } from '../../src/logic/decision.ts'
import { useJobs } from '../../src/shared/jobs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

/** Two single-file pictures of Alps. */
const PICTURES: QueuedPicture[] = [0, 1].map((id) => ({ id, folder: '/Alps', files: [{ fileId: id, etag: `e${id}` }], bytes: 1 }))
const NAMES = new Map([[0, 'IMG_0.JPG'], [1, 'IMG_1.JPG']])

/** The app's delete job over a fake server run that moves every file. */
function setup(server = fakeRejectsRun()) {
	const takeOut = vi.fn<(files: readonly TrashResponseFile[]) => void>()
	const ended = vi.fn()
	const restored = vi.fn()
	const refresh = vi.fn(() => Promise.resolve())
	const jobs = useJobs()
	const deleteJob = useAppDeleteJob({ api: { run: server.api, restore: () => Promise.resolve([]) }, now: () => 0, wait: () => Promise.resolve(), permanentDelete: () => false, announce: () => {}, schedule: fakeScheduler().schedule }, jobs)
	deleteJob.connect({ flush: async () => {}, takeOut, ended, restored, refresh })
	return { server, takeOut, ended, restored, refresh, jobs, deleteJob }
}

describe('useAppDeleteJob', () => {
	it('takes up the user\'s run on the server once the app connects its parts', async () => { // spec: DELETE-005.46
		const server = fakeRejectsRun()
		await server.api.start(PICTURES)
		const { deleteJob, takeOut } = setup(server)
		await flushPromises()

		expect(server.api.status).toHaveBeenCalledWith(0, true)
		expect(deleteJob.phase.value).toBe('done')
		expect(takeOut.mock.calls.flatMap(([files]) => files.map(({ fileId }) => fileId))).toEqual([0, 1])
	})

	it('starts the run on the server, takes the moved files out of the cull and refreshes the folders', async () => { // spec: DELETE-005.26
		const { server, takeOut, refresh, deleteJob } = setup()
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		expect(server.api.start).toHaveBeenCalledWith(PICTURES)
		expect(takeOut.mock.calls.flatMap(([files]) => files.map(({ fileId }) => fileId))).toEqual([0, 1])
		expect(refresh).toHaveBeenCalled()
	})

	it('reads the folders once, when the run ended, not after every answer', async () => { // spec: DELETE-005.43
		const { server, refresh, deleteJob } = setup(fakeRejectsRun(1))
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		expect(server.api.step).toHaveBeenCalledTimes(2)
		expect(refresh).toHaveBeenCalledTimes(1)
	})

	it('shows one trash row under Background jobs and opens the strip from it', async () => { // spec: DELETE-005.25, DELETE-002.43
		const { jobs, deleteJob } = setup()
		void deleteJob.start(PICTURES, NAMES)
		deleteJob.hide()
		await flushPromises()

		expect(jobs.rows.value.map((row) => row.title)).toEqual(['Moved 2 photos to trash'])
		jobs.open('trash')
		expect(deleteJob.hidden.value).toBe(false)
	})

	it('fails loud when used before the app connects its parts', async () => {
		const jobs = useJobs()
		const deleteJob = useAppDeleteJob({ api: { run: fakeRejectsRun().api, restore: () => Promise.resolve([]) }, now: () => 0, wait: () => Promise.resolve(), permanentDelete: () => false, announce: () => {}, schedule: fakeScheduler().schedule }, jobs)
		await expect(() => deleteJob.start(PICTURES, NAMES)).rejects.toThrow('The background delete is not connected')
	})

	it('leaves the photos it holds out of sidecar writes, so a move under way reports no sidecar gone', async () => { // spec: DELETE-005.26
		const server = fakeRejectsRun()
		vi.mocked(server.api.step).mockImplementation(() => new Promise(() => {}))
		const { deleteJob } = setup(server)
		const written = (pictures: readonly Picture<ListingEntry>[], ..._rest: unknown[]) => Promise.resolve({ written: pictures.length, failed: [] })
		const base = { read: vi.fn(), write: vi.fn(written), writeNow: vi.fn(written), writeTags: vi.fn(written) }
		const sidecars = deleteJob.sparing(base, () => {})
		const held = pictureOf(listingEntry(0, '/Alps/IMG_0.JPG'))
		const free = pictureOf(listingEntry(5, '/Alps/IMG_5.JPG'))
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()
		await sidecars.write([held, free], () => UNDECIDED, FLAG_FIELDS)
		await sidecars.writeNow!([held, free], () => UNDECIDED, FLAG_FIELDS)
		await sidecars.writeTags([held, free], { added: [], removed: [] })
		expect(base.write.mock.calls[0]![0]).toEqual([free])
		expect(base.writeNow.mock.calls[0]![0]).toEqual([free])
		expect(base.writeNow.mock.calls[0]!.slice(1)).toEqual([expect.any(Function), FLAG_FIELDS])
		expect(base.writeTags.mock.calls[0]![0]).toEqual([free])
		expect(sidecars.read).toBe(base.read)
	})

	it('answers a rating or tag of a photo it holds as not written, so the cull takes it back, and a flag as saved', async () => { // spec: DELETE-005.26
		const server = fakeRejectsRun()
		vi.mocked(server.api.step).mockImplementation(() => new Promise(() => {}))
		const { deleteJob } = setup(server)
		const written = vi.fn((pictures: readonly Picture<ListingEntry>[]) => Promise.resolve({ written: pictures.length, failed: [] }))
		const refused = vi.fn()
		const sidecars = deleteJob.sparing<SidecarWrites>({ read: vi.fn(), write: written, writeTags: written }, refused)
		const held = pictureOf(listingEntry(0, '/Alps/IMG_0.JPG'))
		const free = pictureOf(listingEntry(5, '/Alps/IMG_5.JPG'))
		const failure = { picture: held, path: '/Alps/IMG_0.JPG', reason: 'inTrashRun' }
		void deleteJob.start(PICTURES, NAMES)
		await flushPromises()

		expect(await sidecars.write([held, free], () => UNDECIDED, FLAG_FIELDS)).toEqual({ written: 1, failed: [] })
		expect(refused).not.toHaveBeenCalled()
		expect(await sidecars.write([held, free], () => UNDECIDED, ['rating'])).toEqual({ written: 1, failed: [failure] })
		expect(await sidecars.writeTags([held], { added: [], removed: [] })).toEqual({ written: 0, failed: [failure] })
		expect(refused.mock.calls).toEqual([[[failure]], [[failure]]])
		expect(written.mock.calls.flatMap(([pictures]) => pictures)).not.toContain(held)
	})

	it('adds no immediate write where the sidecar writes have none', () => { // spec: DELETE-005.26
		const { deleteJob } = setup()
		const written = () => Promise.resolve({ written: 0, failed: [] })
		expect(deleteJob.sparing<SidecarWrites>({ read: vi.fn(), write: written, writeTags: written }, () => {}).writeNow).toBeUndefined()
	})

	it('writes the sidecars of a photo that failed again, as it stays in its folder', async () => { // spec: DELETE-002.42
		const { deleteJob } = setup(fakeRejectsRun(10, { 0: 'locked' }))
		await deleteJob.start(PICTURES, NAMES)
		const written = vi.fn((_pictures: readonly Picture<ListingEntry>[]) => Promise.resolve({ written: 1, failed: [] }))
		const stayed = pictureOf(listingEntry(0, '/Alps/IMG_0.JPG'))

		await deleteJob.sparing<SidecarWrites>({ read: vi.fn(), write: written, writeTags: written }, () => {}).write([stayed], () => UNDECIDED, FLAG_FIELDS)

		expect(deleteJob.markOf([0])).toBe('failed')
		expect(written.mock.calls[0]![0]).toEqual([stayed])
	})
})
