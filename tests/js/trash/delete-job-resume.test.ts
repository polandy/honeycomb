// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DeleteQueue, QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'
import type { DeleteJobHooks } from '../../../src/trash/delete-job.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createQueue, PICTURE_STATE } from '../../../src/logic/delete-queue.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'

/** `count` single-JPEG pictures of `folder` with ids from `first`. */
function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: `e${first + index}` }], bytes: 1 }))
}

/** An answer of every file with `results[fileId]`, trashed by default. */
function answering(results: Record<number, string> = {}) {
	return (chunk: readonly (readonly TrashRequestFile[])[]): TrashResponseFile[][] => chunk.map((picture) => picture.map(({ fileId }) => ({ fileId, result: results[fileId] ?? 'trashed' })))
}

/** A send whose requests wait until the test answers them one by one. */
function heldSend() {
	const held: { chunk: readonly (readonly TrashRequestFile[])[], answer: (value: TrashResponseFile[][]) => void }[] = []
	const send = vi.fn((chunk: readonly (readonly TrashRequestFile[])[]) => new Promise<TrashResponseFile[][]>((answer) => {
		held.push({ chunk, answer })
	}))
	return { send, held }
}

/** The ids of the unanswered pictures of a saved queue. */
const unanswered = (queue: DeleteQueue) => queue.entries.filter(({ state }) => state === PICTURE_STATE.queued || state === PICTURE_STATE.sent).map(({ picture }) => picture.id)

function setup(overrides: Partial<DeleteJobHooks> = {}, stored: DeleteQueue | null = null) {
	const saved: DeleteQueue[] = []
	const release = vi.fn()
	const hooks: DeleteJobHooks = {
		send: vi.fn(async (chunk) => answering()(chunk)),
		restore: vi.fn(async () => []),
		relist: vi.fn(async (failed) => [...failed]),
		wait: vi.fn(async () => {}),
		now: () => 0,
		permanentDelete: () => false,
		protectedError: (error) => error instanceof Error && error.message === 'protected',
		announce: vi.fn(),
		answered: vi.fn(),
		ended: vi.fn(),
		store: {
			load: vi.fn(() => stored),
			save: vi.fn((queue: DeleteQueue) => {
				saved.push(queue)
				return true
			}),
			remove: vi.fn(),
		},
		lock: vi.fn(async () => release),
		originalsProtected: () => false,
		...overrides,
	}
	const jobs = useJobs()
	const job = useDeleteJob(hooks)
	jobs.register(job.job)
	return { job, jobs, hooks, saved, release }
}

describe('a background delete across a reload', () => {
	// spec: DELETE-005.34
	it('stores the queue when it starts and after each answer, and removes it at the end', async () => {
		const { send, held } = heldSend()
		const { job, hooks, saved } = setup({ send })

		const run = job.start(pictures('/Alps', 3, 0), new Map())
		await flushPromises()
		expect(saved.map(unanswered)).toContainEqual([0, 1, 2])
		expect(hooks.store.remove).not.toHaveBeenCalled()

		held[0]!.answer(answering()(held[0]!.chunk))
		await flushPromises()
		expect(unanswered(saved.at(-1)!)).toEqual([1, 2])

		held[1]!.answer(answering()(held[1]!.chunk))
		await run

		expect(job.phase.value).toBe('done')
		expect(hooks.store.remove).toHaveBeenCalledTimes(1)
	})

	// spec: DELETE-005.40
	it('has a request in flight only while one is sent', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send })
		expect(job.inFlight.value).toBe(false)

		const run = job.start(pictures('/Alps', 1, 0), new Map())
		await flushPromises()
		expect(job.inFlight.value).toBe(true)

		held[0]!.answer(answering()(held[0]!.chunk))
		await run
		expect(job.inFlight.value).toBe(false)
	})

	// spec: DELETE-005.39
	it('goes on without storage and says the run cannot resume', async () => {
		const { send, held } = heldSend()
		const { job, hooks } = setup({ send })
		vi.mocked(hooks.store.save).mockReturnValue(false)

		const run = job.start(pictures('/Alps', 2, 0), new Map())
		await flushPromises()

		expect(job.panel.value.note).toBe('You can keep culling. Stop ends the run after the requests on their way; what moved stays in the trash bin. This run cannot resume after a reload.')
		held[0]!.answer(answering()(held[0]!.chunk))
		await flushPromises()
		held[1]!.answer(answering()(held[1]!.chunk))
		await run
		expect(job.phase.value).toBe('done')
	})

	it('tells a stored run that a reload pauses it', async () => {
		const { send } = heldSend()
		const { job } = setup({ send })

		void job.start(pictures('/Alps', 2, 0), new Map())
		await flushPromises()

		expect(job.panel.value.note).toBe('You can keep culling. Stop ends the run after the requests on their way; what moved stays in the trash bin. Reloading the page pauses the run; honeycomb offers to resume it.')
	})

	// spec: DELETE-005.35
	it('offers a stored queue as paused, with Resume and Cancel delete, and sends nothing yet', async () => {
		const { job, jobs, hooks, release } = setup({}, createQueue('run-1', [...pictures('/Alps', 100, 0), ...pictures('/Beach', 20, 100)]))

		await job.offerStored()

		expect(job.phase.value).toBe('paused')
		expect(job.hidden.value).toBe(false)
		expect(job.lines.value).toEqual(['Delete paused: 120 photos not moved yet', 'Tap to resume or cancel'])
		expect(job.actions.value).toEqual(['resume', 'cancel'])
		expect(job.panel.value.title).toBe('Delete paused')
		expect(job.panel.value.note).toBe('The photos stay rejected in their folders until you resume.')
		expect(job.panel.value.folders.map(({ name, count }) => [name, count])).toEqual([['Alps', '0 of 100'], ['Beach', '0 of 20']])
		expect(jobs.rows.value).toEqual([expect.objectContaining({ kind: 'trash', status: 'paused', done: 0, total: 120 })])
		expect(job.inFlight.value).toBe(false)
		expect(hooks.send).not.toHaveBeenCalled()
		expect(release).not.toHaveBeenCalled()
	})

	// spec: DELETE-005.35, DELETE-005.13
	it('resumes with the stored ETags and counts the pictures changed or rescued meanwhile as stayed', async () => {
		const send = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => answering({ 1: 'changed', 2: 'decisionChanged' })(chunk))
		const { job, hooks, release } = setup({ send }, createQueue('run-1', pictures('/Alps', 4, 0)))
		await job.offerStored()

		await job.resume()

		expect(send.mock.calls.flatMap(([chunk]) => chunk.flat())).toEqual(pictures('/Alps', 4, 0).flatMap(({ files }) => files))
		expect(job.phase.value).toBe('done')
		expect(job.progress.value).toEqual(expect.objectContaining({ total: 4, moved: 2, skipped: 2, failed: 0 }))
		expect(job.lines.value[0]).toBe('Moved 2 photos to trash')
		expect(job.panel.value.stayed).toBe('2 photos stayed in place: they changed or were rescued since the listing.')
		expect(hooks.answered).toHaveBeenCalledWith(new Set([0]))
		expect(hooks.store.remove).toHaveBeenCalledTimes(1)
		expect(hooks.announce).toHaveBeenCalledWith('Moving 4 photos to trash. It runs in the background.')

		job.close()
		await flushPromises()
		expect(release).toHaveBeenCalledTimes(1)
	})

	// spec: DELETE-005.36
	it('Cancel delete removes the entry, sends nothing and leaves the strip', async () => {
		const { job, jobs, hooks, release } = setup({}, createQueue('run-1', pictures('/Alps', 3, 0)))
		await job.offerStored()

		job.close()
		await flushPromises()

		expect(hooks.store.remove).toHaveBeenCalledTimes(1)
		expect(hooks.send).not.toHaveBeenCalled()
		expect(job.phase.value).toBeNull()
		expect(jobs.rows.value).toEqual([])
		expect(release).toHaveBeenCalledTimes(1)
	})

	it('Stop under Background jobs cancels a paused delete the same way', async () => {
		const { job, hooks } = setup({}, createQueue('run-1', pictures('/Alps', 3, 0)))
		await job.offerStored()

		job.job.stop()

		expect(hooks.store.remove).toHaveBeenCalledTimes(1)
		expect(job.phase.value).toBeNull()
	})

	// spec: DELETE-005.33
	it('with protected originals offers only Cancel delete and names the switch', async () => {
		const { job } = setup({ originalsProtected: () => true }, createQueue('run-1', pictures('/Alps', 3, 0)))
		await job.offerStored()

		expect(job.actions.value).toEqual(['cancel'])
		expect(job.lines.value).toEqual(['Delete paused: 3 photos not moved yet', 'Deleting and moving is turned off by the administrator.'])
		expect(job.panel.value.note).toBe('Deleting and moving is turned off by the administrator.')
		await job.resume()
		expect(job.phase.value).toBe('paused')
	})

	// spec: DELETE-005.37
	it('asks for the lock before it reads the stored queue, and lets go of it when there is none', async () => {
		let grant = (_release: () => void): void => {}
		const lock = vi.fn(() => new Promise<() => void>((resolve) => (grant = resolve)))
		const { job, hooks } = setup({ lock }, null)

		const offered = job.offerStored()
		await flushPromises()
		expect(hooks.store.load).not.toHaveBeenCalled()

		const release = vi.fn()
		grant(release)
		await offered
		expect(hooks.store.load).toHaveBeenCalledTimes(1)
		expect(job.phase.value).toBeNull()
		expect(release).toHaveBeenCalledTimes(1)
	})

	it('offers nothing when the tab started its own run meanwhile', async () => {
		let grant = (_release: () => void): void => {}
		const lock = vi.fn()
			.mockImplementationOnce(() => new Promise<() => void>((resolve) => (grant = resolve)))
			.mockImplementation(async () => vi.fn())
		const { send } = heldSend()
		const { job, hooks } = setup({ lock, send }, createQueue('run-1', pictures('/Beach', 3, 100)))

		const offered = job.offerStored()
		void job.start(pictures('/Alps', 2, 0), new Map())
		const release = vi.fn()
		grant(release)
		await offered

		expect(job.phase.value).toBe('checking')
		expect(job.progress.value.total).toBe(2)
		expect(release).toHaveBeenCalledTimes(1)
		expect(hooks.store.remove).not.toHaveBeenCalled()
	})

	it('holds the lock from the start of a run until it is closed', async () => {
		const { job, hooks, release } = setup()

		await job.start(pictures('/Alps', 1, 0), new Map())
		expect(hooks.lock).toHaveBeenCalledTimes(1)
		expect(release).not.toHaveBeenCalled()

		job.close()
		await flushPromises()
		expect(release).toHaveBeenCalledTimes(1)
	})
})
