// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'
import type { DeleteJobHooks } from '../../../src/trash/delete-job.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { RateLimitedError } from '../../../src/logic/retry-after.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'

const MB = 1024 * 1024

/** `count` single-JPEG pictures of `folder` with ids from `first`. */
function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: `e${first + index}` }], bytes: MB }))
}

const NAMES = new Map(Array.from({ length: 600 }, (_, index) => [index, `IMG_${index}.JPG`]))

/** An answer of every file with `results[fileId]`, trashed by default, deleted when sent permanent. */
function answering(results: Record<number, string> = {}) {
	return (chunk: readonly (readonly TrashRequestFile[])[]): TrashResponseFile[][] => chunk.map((picture) => picture.map(({ fileId, permanent }) => ({ fileId, result: permanent ? 'deleted' : (results[fileId] ?? 'trashed') })))
}

/** A send whose requests wait until the test answers them one by one. */
function heldSend() {
	const held: { chunk: readonly (readonly TrashRequestFile[])[], answer: (value: TrashResponseFile[][]) => void, fail: (error: unknown) => void }[] = []
	const send = vi.fn((chunk: readonly (readonly TrashRequestFile[])[]) => new Promise<TrashResponseFile[][]>((answer, fail) => {
		held.push({ chunk, answer, fail })
	}))
	return { send, held }
}

function setup(overrides: Partial<DeleteJobHooks> = {}) {
	let clock = 0
	const hooks: DeleteJobHooks = {
		send: vi.fn(async (chunk) => {
			clock += 100
			return answering()(chunk)
		}),
		restore: vi.fn(async (request: readonly (readonly number[])[]) => request.map((picture) => picture.map((fileId) => ({ fileId, result: 'restored' })))),
		relist: vi.fn(async (failed) => [...failed]),
		wait: vi.fn(async () => {}),
		now: () => clock,
		permanentDelete: () => true,
		protectedError: (error) => error instanceof Error && error.message === 'protected',
		announce: vi.fn(),
		answered: vi.fn(),
		ended: vi.fn(),
		store: { load: () => null, save: () => true, remove: vi.fn() },
		lock: async () => () => {},
		originalsProtected: () => false,
		...overrides,
	}
	const jobs = useJobs()
	const job = useDeleteJob(hooks)
	jobs.register(job.job)
	return { job, jobs, hooks }
}

describe('useDeleteJob', () => {
	// spec: DELETE-005.11, DELETE-005.30
	it('sends one request at a time, the first with one picture, each next twice as many up to 10, every picture once', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send })
		const run = job.start(pictures('/Photos/Alps', 25, 0), NAMES)

		expect(job.phase.value).toBe('checking')
		expect(job.lines.value).toEqual(['Checking the photos…', '25 rejected photos in 1 folder'])
		const sizes: number[] = []
		while (held.length > sizes.length) {
			const next = held[sizes.length]!
			sizes.push(next.chunk.length)
			expect(send).toHaveBeenCalledTimes(sizes.length)
			next.answer(answering()(next.chunk))
			await flushPromises()
			if (sizes.length === 1) {
				expect(job.lines.value[0]).toBe('Moving to trash · 1 of 25')
			}
		}
		await run

		expect(sizes).toEqual([1, 2, 4, 8, 10])
		expect(send.mock.calls.flatMap(([chunk]) => chunk.map((picture) => picture[0]!.fileId))).toEqual(Array.from({ length: 25 }, (_, index) => index))
	})

	// spec: DELETE-005.12
	it('Stop says Stopping at once, sends nothing more after the answer in flight, and ends Stopped with Restore', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send })
		const run = job.start(pictures('/Photos/Alps', 5, 0), NAMES)

		job.stop()
		expect(job.lines.value[0]).toBe('Stopping…')
		expect(job.actions.value).toEqual([])
		held[0]!.answer(answering()(held[0]!.chunk))
		await run

		expect(send).toHaveBeenCalledTimes(1)
		expect(job.phase.value).toBe('stopped')
		expect(job.lines.value).toEqual(['Stopped: moved 1 of 5', '4 rejected photos not moved'])
		expect(job.actions.value).toEqual(['restore', 'close'])
		expect(job.restoreLabel.value).toBe('Restore 1')
	})

	// spec: DELETE-005.15, DELETE-005.41
	it('ends green with what moved and Restore, announces only the start, each quarter and the end, and stays until Close', async () => {
		const { job, jobs, hooks } = setup()
		job.hide()

		await job.start(pictures('/Photos/Alps', 10, 0), NAMES)

		expect(job.phase.value).toBe('done')
		expect(job.tone.value).toBe('ok')
		expect(job.lines.value).toEqual(['Moved 10 photos to trash', '10 MB freed · Restore possible'])
		expect(job.actions.value).toEqual(['restore', 'close'])
		expect(job.restoreLabel.value).toBe('Restore 10')
		expect(vi.mocked(hooks.announce).mock.calls.map(([text]) => text)).toEqual([
			'Moving 10 photos to trash. It runs in the background.',
			'Moving to trash: 3 of 10 photos',
			'Moving to trash: 7 of 10 photos',
			'Moved 10 photos to trash.',
		])
		expect(jobs.rows.value).toEqual([expect.objectContaining({ kind: 'trash', title: 'Moved 10 photos to trash', status: 'done', done: 10, total: 10 })])
		expect(hooks.ended).toHaveBeenCalledTimes(1)

		job.close()
		expect(job.phase.value).toBeNull()
		expect(jobs.rows.value).toEqual([])
	})

	// spec: DELETE-005.25
	it('Hide leaves the run under Background jobs, and opening it there shows the strip and the panel again', async () => {
		const { send, held } = heldSend()
		const { job, jobs } = setup({ send })
		void job.start(pictures('/Photos/Alps', 3, 0), NAMES)
		job.open()
		expect(job.expanded.value).toBe(true)

		job.hide()
		expect(job.hidden.value).toBe(true)
		expect(job.expanded.value).toBe(false)
		expect(jobs.rows.value).toEqual([expect.objectContaining({ kind: 'trash', status: 'running', done: 0, total: 3 })])
		expect(send).toHaveBeenCalledTimes(1)

		expect(jobs.open('trash')).toBe(true)
		expect(job.hidden.value).toBe(false)
		expect(job.expanded.value).toBe(true)
		held[0]!.answer(answering()(held[0]!.chunk))
	})

	// spec: DELETE-005.24
	it('says the time left after 30 photos and counting before, per folder, with files and space moved', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send, now: () => held.length * 1000 })
		void job.start([...pictures('/Photos/Alps', 20, 0), ...pictures('/Photos/Beach', 30, 100)], NAMES)

		const answerNext = async () => {
			const next = held.at(-1)!
			next.answer(answering()(next.chunk))
			await flushPromises()
		}
		await answerNext()
		expect(job.lines.value).toEqual(['Moving to trash · 1 of 50', 'Alps · counting…'])
		for (let round = 0; round < 4; round++) {
			await answerNext()
		}

		expect(job.panel.value).toMatchObject({ title: 'Moving to trash', count: '25 of 50 photos', moved: '25 files · 25 MB', timeLeft: 'counting…' })
		await answerNext()
		expect(job.panel.value.timeLeft).toBe('about 3 s left')
		expect(job.lines.value[1]).toBe('Beach · about 3 s left')
		expect(job.panel.value.folders).toEqual([
			{ name: 'Alps', count: '20 of 20', done: 20, failed: 0, total: 20, state: 'done', cause: '' },
			{ name: 'Beach', count: '15 of 30', done: 15, failed: 0, total: 30, state: 'current', cause: '' },
		])
		expect(job.actions.value).toEqual(['stop', 'hide'])
	})

	// spec: DELETE-005.26
	it('marks queued and moving photos and tells which moved as each answer lands', async () => {
		const { send, held } = heldSend()
		const { job, hooks } = setup({ send })
		void job.start(pictures('/Photos/Alps', 3, 0), NAMES)

		expect([0, 1, 2].map((id) => job.markOf([id]))).toEqual(['moving', 'queued', 'queued'])
		expect(job.markOf([99])).toBeNull()
		held[0]!.answer(answering()(held[0]!.chunk))
		await flushPromises()

		expect(hooks.answered).toHaveBeenCalledWith(new Set([0]))
		expect([0, 1, 2].map((id) => job.markOf([id]))).toEqual([null, 'moving', 'moving'])
	})

	// spec: DELETE-005.28
	it('a photo unflagged meanwhile leaves the queue and the total, one in flight stays with the server', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send })
		void job.start(pictures('/Photos/Alps', 3, 0), NAMES)

		job.keep([0, 2])

		expect(job.markOf([2])).toBeNull()
		expect(job.markOf([0])).toBe('moving')
		expect(job.lines.value[1]).toBe('2 rejected photos in 1 folder')
		held[0]!.answer(answering()(held[0]!.chunk))
		await flushPromises()
		expect(job.lines.value[0]).toBe('Moving to trash · 1 of 2')
	})

	// spec: DELETE-005.27
	it('a second delete joins the queue: one job, the total grows, a queued photo is not sent twice', async () => {
		const { send, held } = heldSend()
		const { job } = setup({ send })
		const first = job.start(pictures('/Photos/Alps', 3, 0), NAMES)

		void job.start([...pictures('/Photos/Alps', 2, 1), ...pictures('/Photos/Beach', 2, 100)], NAMES)

		expect(job.lines.value[1]).toBe('5 rejected photos in 2 folders')
		while (held.length > 0) {
			const next = held.shift()!
			next.answer(answering()(next.chunk))
			await flushPromises()
		}
		await first
		expect(send.mock.calls.flatMap(([chunk]) => chunk.map((picture) => picture[0]!.fileId))).toEqual([0, 1, 2, 100, 101])
		expect(job.lines.value[0]).toBe('Moved 5 photos to trash')
	})

	// spec: DELETE-005.29
	it('ends amber with the failed count and the folder cause, comes back when hidden, and Try again sends only the failed photos listed afresh', async () => {
		const results: Record<number, string> = { 101: 'locked', 102: 'locked', 103: 'locked' }
		const { job, hooks } = setup({ send: vi.fn(async (chunk) => answering(results)(chunk)) })
		const run = job.start([...pictures('/Photos/Alps', 2, 0), ...pictures('/Photos/Lena', 4, 100)], NAMES)
		job.hide()
		await run

		expect(job.phase.value).toBe('partial')
		expect(job.tone.value).toBe('warn')
		expect(job.hidden.value).toBe(false)
		expect(job.lines.value).toEqual(['Moved 3 of 6 · 3 failed', 'Tap for details and Try again'])
		expect(job.panel.value.note).toBe('3 photos could not be moved; they stay rejected in their folder. What moved stays in the trash bin.')
		expect(job.panel.value.folders[1]).toMatchObject({ name: 'Lena', state: 'partial', cause: '3 photos: File is locked (another process is writing to it). Nothing of them moved.' })
		expect(job.actions.value).toEqual(['restore', 'retry', 'close'])
		expect(vi.mocked(hooks.announce).mock.calls.at(-1)).toEqual(['Moved 3 of 6 photos to trash; 3 failed.'])

		delete results[101]
		delete results[102]
		delete results[103]
		vi.mocked(hooks.send).mockClear()
		await job.retry()

		expect(hooks.relist).toHaveBeenCalledWith(pictures('/Photos/Lena', 3, 101))
		expect(vi.mocked(hooks.send).mock.calls.flatMap(([chunk]) => chunk.map((picture) => picture[0]!.fileId))).toEqual([101, 102, 103])
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.31
	it('waits when the server asks for a pause and sends the same chunk again', async () => {
		let release = () => {}
		const wait = vi.fn((_seconds: number) => new Promise<void>((resolve) => {
			release = resolve
		}))
		const send = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => answering()(chunk))
		send.mockRejectedValueOnce(new RateLimitedError(30))
		const { job } = setup({ send, wait })
		const run = job.start(pictures('/Photos/Alps', 2, 0), NAMES)
		await flushPromises()

		expect(job.phase.value).toBe('waiting')
		expect(job.lines.value[0]).toBe('Waiting: the server asks for a pause')
		expect(wait).toHaveBeenCalledWith(30)
		release()
		await run

		expect(send.mock.calls.map(([chunk]) => chunk.map((picture) => picture[0]!.fileId))).toEqual([[0], [0], [1]])
		expect(job.lines.value[0]).toBe('Moved 2 photos to trash')
	})

	// spec: DELETE-005.32
	it('three failed requests in a row end partial with the rest not sent, and Try again sends them all', async () => {
		const send = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => answering()(chunk))
		send.mockResolvedValueOnce([[{ fileId: 0, result: 'trashed' }]]).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
		const { job } = setup({ send })

		await job.start(pictures('/Photos/Alps', 20, 0), NAMES)

		expect(send).toHaveBeenCalledTimes(4)
		expect(job.phase.value).toBe('partial')
		expect(job.lines.value[0]).toBe('Moved 1 of 20 · 19 failed')
		await job.retry()
		expect(job.lines.value[0]).toBe('Moved 20 photos to trash')
	})

	// spec: DELETE-005.14
	it('asks before deleting for good, comes back when hidden, and goes on after either answer', async () => {
		const send = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => answering({ 1: 'noTrashBin' })(chunk))
		const { job } = setup({ send })
		const run = job.start(pictures('/Photos/Alps', 4, 0), NAMES)
		job.hide()
		await flushPromises()
		await flushPromises()

		expect(job.phase.value).toBe('asking')
		expect(job.lines.value[0]).toBe('A decision waits')
		expect(job.hidden.value).toBe(false)
		expect(job.asking.value).toEqual([{ name: 'IMG_1.JPG', reason: 'No trash bin on this storage' }])
		const sentBefore = send.mock.calls.length
		await flushPromises()
		expect(send).toHaveBeenCalledTimes(sentBefore)

		job.answerPermanent(true)
		await run

		expect(send.mock.calls.some(([chunk]) => chunk.some((picture) => picture.some((file) => file.fileId === 1 && file.permanent === true)))).toBe(true)
		expect(job.lines.value[0]).toBe('Moved 4 photos to trash')
	})

	// spec: DELETE-005.14
	it('leaves the unkept file in place when the warning is cancelled, and never asks with delete for good off', async () => {
		const send = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => answering({ 1: 'tooLarge' })(chunk))
		const { job } = setup({ send })
		const run = job.start(pictures('/Photos/Alps', 2, 0), NAMES)
		await flushPromises()
		await flushPromises()
		job.answerPermanent(false)
		await run
		expect(send.mock.calls.flat(3).some((file) => file.permanent === true)).toBe(false)
		expect(job.lines.value[0]).toBe('Moved 1 photo to trash')

		const off = setup({ send: vi.fn(async (chunk) => answering({ 1: 'tooLarge' })(chunk)), permanentDelete: () => false })
		await off.job.start(pictures('/Photos/Alps', 2, 0), NAMES)
		expect(off.job.asking.value).toBeNull()
	})

	// spec: DELETE-005.19, DELETE-005.41
	it('restores what moved from the panel and ends Restored, naming what could not come back', async () => {
		const restore = vi.fn(async (request: readonly (readonly number[])[]) => request.map((picture) => picture.map((fileId) => ({ fileId, result: fileId === 2 ? 'conflict' : 'restored' }))))
		const { job, hooks } = setup({ restore })
		await job.start(pictures('/Photos/Alps', 3, 0), NAMES)

		const restoring = job.restore()
		expect(job.lines.value[0]).toBe('Restoring · 0 of 3')
		expect(job.actions.value).toEqual([])
		await restoring

		expect(restore).toHaveBeenCalledWith([[0], [1], [2]])
		expect(job.phase.value).toBe('restored')
		expect(job.lines.value).toEqual(['Restored 2 photos', 'They are rejected again'])
		expect(job.panel.value.problems).toEqual(['IMG_2.JPG: A file of that name is in its place'])
		expect(job.actions.value).toEqual(['close'])
		expect(vi.mocked(hooks.announce).mock.calls.at(-1)).toEqual(['Restored 2 photos. They are rejected again.'])
		expect(hooks.ended).toHaveBeenCalledTimes(2)
	})

	// spec: DELETE-005.19
	it('says so when the restore fails and keeps Restore', async () => {
		const { job } = setup({ restore: vi.fn().mockRejectedValue(new Error('offline')) })
		await job.start(pictures('/Photos/Alps', 2, 0), NAMES)

		await job.restore()

		expect(job.phase.value).toBe('done')
		expect(job.panel.value.problems).toEqual(['Could not restore the photos; they are still in the Nextcloud trash bin.'])
		expect(job.actions.value).toEqual(['restore', 'close'])
	})

	it('ends failed with the administrator line and sends nothing more when a request answers protected', async () => {
		const send = vi.fn().mockRejectedValue(new Error('protected'))
		const { job } = setup({ send })

		await job.start(pictures('/Photos/Alps', 5, 0), NAMES)

		expect(send).toHaveBeenCalledTimes(1)
		expect(job.phase.value).toBe('failed')
		expect(job.tone.value).toBe('error')
		expect(job.lines.value).toEqual(['Not moved', 'Deleting and moving is turned off by the administrator.'])
		expect(job.actions.value).toEqual(['close'])
	})

	it('ends failed when nothing could be moved', async () => {
		const { job } = setup({ send: vi.fn().mockRejectedValue(new Error('offline')) })

		await job.start(pictures('/Photos/Alps', 1, 0), NAMES)

		expect(job.lines.value).toEqual(['Not moved', '1 photo failed'])
	})

	it('a delete confirmed while the strip shows an end runs the job again', async () => {
		const { job, hooks } = setup()
		await job.start(pictures('/Photos/Alps', 2, 0), NAMES)

		await job.start(pictures('/Photos/Beach', 1, 100), NAMES)

		expect(job.lines.value[0]).toBe('Moved 3 photos to trash')
		expect(hooks.ended).toHaveBeenCalledTimes(2)
	})

	it('shows nothing before a start', () => {
		const { job, jobs } = setup()

		expect(job.phase.value).toBeNull()
		expect(job.lines.value).toEqual(['', ''])
		expect(job.markOf([1])).toBeNull()
		expect(jobs.rows.value).toEqual([])
	})
})
