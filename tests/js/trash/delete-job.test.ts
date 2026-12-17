// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture, RestoreRequest } from '../../../src/logic/delete-queue.ts'
import type { DeleteJobHooks } from '../../../src/trash/delete-job.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useJobs } from '../../../src/shared/jobs.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'
import { failureReason } from '../../../src/trash/trash-text.ts'
import { fakeRejectsRun } from './fake-rejects-run.ts'

const MB = 1024 * 1024

/** `count` single-JPEG pictures of `folder` with ids from `first`. */
function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: `e${first + index}` }], bytes: MB }))
}

/** An axios error the browser raised without an answer, as for a request that never reached the server. */
function unansweredError() {
	return Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined })
}

/** An axios error of a request the server answered with `status`. */
function answeredError(status: number) {
	return Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: { status, data: {} } })
}

const NAMES = new Map(Array.from({ length: 600 }, (_, index) => [index, `IMG_${index}.JPG`]))

function setup(server = fakeRejectsRun(), overrides: Partial<DeleteJobHooks> = {}) {
	let clock = 0
	const hooks: DeleteJobHooks = {
		run: { ...server.api, step: vi.fn(async (after: number) => {
			clock += 1000
			return server.api.step(after)
		}) },
		restore: vi.fn(async (request: readonly RestoreRequest[]) => request.map((picture) => ('files' in picture ? picture.files : picture).map((fileId) => ({ fileId, result: 'restored' })))),
		wait: vi.fn(async () => {}),
		now: () => clock,
		permanentDelete: () => true,
		protectedError: (error) => error instanceof Error && error.message === 'protected',
		announce: vi.fn(),
		answered: vi.fn(),
		ended: vi.fn(),
		...overrides,
	}
	const jobs = useJobs()
	const job = useDeleteJob(hooks)
	jobs.register(job.job)
	return { job, jobs, hooks, server }
}

describe('useDeleteJob', () => {
	// spec: DELETE-005.44, DELETE-005.45
	it('starts the run on the server with the confirmed pictures and steps it until it ends', async () => {
		const { job, hooks, server } = setup(fakeRejectsRun(10))
		const started = job.start(pictures('2024/Rome', 25, 1), NAMES)
		expect([job.phase.value, job.lines.value[0]]).toEqual(['checking', 'Checking the photos…'])
		await started

		expect(hooks.run.start).toHaveBeenCalledWith(pictures('2024/Rome', 25, 1))
		expect(vi.mocked(hooks.run.step).mock.calls.map(([after]) => after)).toEqual([0, 10, 20])
		expect(server.state.log).toEqual(Array.from({ length: 25 }, (_, index) => index + 1))
		expect(job.phase.value).toBe('done')
		expect(job.lines.value).toEqual(['Moved 25 photos to trash', '25 MB freed · Restore possible'])
	})

	// spec: DELETE-005.41, DELETE-005.15
	it('ends green, announces the start, each quarter and the end, refreshes once and stays until Close, which the server forgets', async () => {
		const { job, hooks, server } = setup(fakeRejectsRun(1))
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			job.hide()
			return step(after)
		})
		await job.start(pictures('Rome', 4, 1), NAMES)

		expect(vi.mocked(hooks.announce).mock.calls.map(([text]) => text)).toEqual([
			'Moving 4 photos to trash. It runs in the background.',
			'Moving to trash: 1 of 4 photos',
			'Moving to trash: 2 of 4 photos',
			'Moving to trash: 3 of 4 photos',
			'Moved 4 photos to trash.',
		])
		expect(hooks.ended).toHaveBeenCalledTimes(1)
		expect([job.phase.value, job.hidden.value, job.actions.value]).toEqual(['done', true, ['restore', 'close']])
		job.close()
		await flushPromises()
		expect([job.phase.value, server.state.id]).toEqual([null, ''])
	})

	// spec: DELETE-005.26
	it('marks the photos the server has not answered as queued and tells which moved as each answer lands', async () => {
		const server = fakeRejectsRun(1)
		const marks: (string | null)[] = []
		const { job, hooks } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			marks.push(job.markOf([2]))
			return step(after)
		})
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(marks).toEqual(['queued', 'queued'])
		expect(vi.mocked(hooks.answered).mock.calls.map(([ids]) => [...ids])).toEqual([[1], [2]])
		expect(job.markOf([2])).toBe(null)
	})

	// spec: DELETE-005.12
	it('Stop says Stopping at once, the server ends after the chunk in flight, and the strip ends Stopped with Restore', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server, { wait: vi.fn(async () => {}) })
		const step = vi.mocked(server.api.step).getMockImplementation()!
		let stopped = false
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			const run = await step(after)
			if (!stopped) {
				stopped = true
				job.stop()
				expect(job.phase.value).toBe('stopping')
			}
			return run
		})
		await job.start(pictures('Rome', 3, 1), NAMES)
		await flushPromises()

		expect(server.api.stop).toHaveBeenCalled()
		expect(server.state.log).toEqual([1])
		expect(job.phase.value).toBe('stopped')
		expect(job.lines.value[0]).toBe('Stopped: moved 1 of 3')
		expect(job.actions.value).toEqual(['restore', 'close'])
	})

	// spec: DELETE-005.13
	it('counts a photo that changed, was rescued or vanished as stayed, never as moved', async () => {
		const { job } = setup(fakeRejectsRun(10, { 1: 'decisionChanged', 2: 'changed', 3: 'notFound' }))
		await job.start(pictures('Rome', 4, 1), NAMES)

		expect([job.phase.value, job.progress.value.moved, job.progress.value.skipped]).toEqual(['done', 1, 3])
		expect(job.panel.value.stayed).toBe('3 photos stayed in place: they changed or were rescued since the listing.')
	})

	// spec: DELETE-005.29
	it('ends amber with the failed count and the folder cause, comes back when hidden, and Try again has the server send only the failed photos', async () => {
		const { job, server } = setup(fakeRejectsRun(10, { 2: 'locked' }))
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			job.hide()
			return step(after)
		})
		await job.start(pictures('Rome', 3, 1), NAMES)

		expect([job.phase.value, job.hidden.value, job.lines.value[0]]).toEqual(['partial', false, 'Moved 2 of 3 · 1 failed'])
		expect(job.panel.value.folders[0]!.cause).toBe('1 photo: File is locked (another process is writing to it). It did not move.')
		await job.retry()

		expect(server.state.log).toEqual([1, 2, 3, 2])
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.14
	it('asks before deleting for good while the server goes on, and only a confirm sends the file for good', async () => {
		const { job, server } = setup(fakeRejectsRun(10, { 2: 'tooLarge' }))
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			job.hide()
			return step(after)
		})
		await job.start(pictures('Rome', 3, 1), NAMES)

		expect([job.phase.value, job.hidden.value, job.asking.value]).toEqual(['asking', false, [{ name: 'IMG_2.JPG', reason: expect.any(String) }]])
		expect(server.state.end).toBe('done')
		job.answerPermanent(true)
		await flushPromises()

		expect(server.api.permanent).toHaveBeenCalledWith([2], 3)
		expect(server.state.answers.get(2)).toEqual([{ fileId: 2, result: 'deleted' }])
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.14
	it('leaves the unkept file in place when the warning is cancelled, and never asks with delete for good off', async () => {
		const cancelled = setup(fakeRejectsRun(10, { 2: 'tooLarge' }))
		await cancelled.job.start(pictures('Rome', 2, 1), NAMES)
		cancelled.job.answerPermanent(false)
		await flushPromises()
		expect([cancelled.job.phase.value, cancelled.server.api.permanent]).toEqual(['done', expect.anything()])
		expect(cancelled.server.api.permanent).not.toHaveBeenCalled()

		const off = setup(fakeRejectsRun(10, { 2: 'tooLarge' }), { permanentDelete: () => false })
		await off.job.start(pictures('Rome', 2, 1), NAMES)
		expect([off.job.phase.value, off.job.asking.value]).toEqual(['done', null])
	})

	// spec: DELETE-005.33
	it('a start the server refuses for protected originals ends failed with the administrator line, nothing queued', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(new Error('protected'))
		const { job } = setup(server)
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(job.phase.value).toBe('failed')
		expect(job.lines.value).toEqual(['Not moved', 'Deleting and moving is turned off by the administrator.'])
		expect(server.api.step).not.toHaveBeenCalled()
		job.close()
		expect([job.phase.value, server.api.dismiss]).toEqual([null, expect.anything()])
		expect(server.api.dismiss).not.toHaveBeenCalled()
	})

	// spec: DELETE-005.50, DELETE-005.52
	it('a start the server does not accept names that as the cause, not a failed move of each file, and is not sent again', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { job } = setup(server)
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(job.phase.value).toBe('failed')
		expect(job.progress.value.folders.map(({ reasons }) => reasons)).toEqual([[{ reason: 'notAccepted', count: 2 }]])
		expect(failureReason('notAccepted')).toBe('The server did not take the delete, so nothing moved')
		expect(server.api.start).toHaveBeenCalledTimes(1)
	})

	// spec: DELETE-005.52
	it('a start without an answer is sent once more and the run goes on to its end', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(unansweredError())
		const { job } = setup(server)
		await job.start(pictures('Rome', 3, 1), NAMES)

		expect(server.api.start).toHaveBeenCalledTimes(2)
		expect(vi.mocked(server.api.start).mock.calls[1]).toEqual([pictures('Rome', 3, 1)])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed]).toEqual(['done', 3, 0])
		expect(server.state.log).toEqual([1, 2, 3])
	})

	// spec: DELETE-005.50, DELETE-005.52
	it('a start without an answer twice ends failed as not reaching the server, every photo left in place', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())
		const { job } = setup(server)
		await job.start([...pictures('Rome', 2, 1), ...pictures('Paris', 1, 3)], NAMES)

		expect(server.api.start).toHaveBeenCalledTimes(2)
		expect(server.api.step).not.toHaveBeenCalled()
		expect(job.phase.value).toBe('failed')
		expect([job.progress.value.moved, job.progress.value.files, job.progress.value.failed]).toEqual([0, 0, 3])
		expect(job.progress.value.folders.map(({ reasons }) => reasons)).toEqual([[{ reason: 'unreachable', count: 2 }], [{ reason: 'unreachable', count: 1 }]])
		expect(job.panel.value.folders.map(({ cause }) => cause)).toEqual([
			'2 photos: Could not reach the server, so the delete did not start. Nothing of them moved.',
			'1 photo: Could not reach the server, so the delete did not start. It did not move.',
		])
	})

	// spec: DELETE-005.53
	it('a start of more than 16 KiB goes in parts that join one run, read in full once, and every photo moves', async () => {
		const { job, server } = setup(fakeRejectsRun(100))
		const confirmed = [...pictures('2024/Rome', 300, 1), ...pictures('2025/Paris', 340, 301)]
		await job.start(confirmed, NAMES)

		const first = vi.mocked(server.api.start).mock.calls
		const parts = vi.mocked(server.api.add).mock.calls
		expect(first).toHaveLength(1)
		expect(parts.length).toBeGreaterThan(1)
		expect(parts.every(([, runId]) => runId === 'run-1')).toBe(true)
		expect([...first[0]![0], ...parts.flatMap(([part]) => part)]).toEqual(confirmed)
		expect(vi.mocked(server.api.status).mock.calls).toEqual([[0, true]])
		expect(server.state.log).toEqual(confirmed.map(({ id }) => id))
		expect([job.phase.value, job.progress.value.moved, job.progress.value.total]).toEqual(['done', 640, 640])
	})

	// spec: DELETE-005.53
	it('a later part without an answer twice fails its photos and those after it as not reaching the server, and the run moves the rest', async () => {
		const server = fakeRejectsRun(100)
		vi.mocked(server.api.add).mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())
		const { job } = setup(server)
		const confirmed = [...pictures('2024/Rome', 300, 1), ...pictures('2025/Paris', 340, 301)]
		await job.start(confirmed, NAMES)

		const sent = vi.mocked(server.api.start).mock.calls[0]![0].length
		expect(server.api.add).toHaveBeenCalledTimes(2)
		expect(server.state.log).toEqual(confirmed.slice(0, sent).map(({ id }) => id))
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed]).toEqual(['partial', sent, 640 - sent])
		expect(job.progress.value.folders.map(({ reasons }) => reasons)).toEqual([[{ reason: 'unreachable', count: 300 - sent }], [{ reason: 'unreachable', count: 340 }]])
	})

	// spec: DELETE-005.53
	it('a start that fits 16 KiB is one request whose answer is shown without reading the run again', async () => {
		const { job, server } = setup(fakeRejectsRun(100))
		await job.start(pictures('Rome', 20, 1), NAMES)

		expect([vi.mocked(server.api.start).mock.calls.length, vi.mocked(server.api.add).mock.calls.length, vi.mocked(server.api.status).mock.calls.length]).toEqual([1, 0, 0])
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.50, DELETE-005.52
	it('a start the app fails to send names that as the cause and is not sent again', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(new TypeError('files is undefined'))
		const { job } = setup(server)
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(server.api.start).toHaveBeenCalledTimes(1)
		expect(job.phase.value).toBe('failed')
		expect(job.progress.value.folders.map(({ reasons }) => reasons)).toEqual([[{ reason: 'notStarted', count: 2 }]])
		expect(failureReason('notStarted')).toBe('honeycomb could not send the delete, so nothing moved')
	})

	// spec: DELETE-005.33, DELETE-005.48
	it('a run the server ends failed shows the reason and counts the rest as not sent', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			const run = await step(after)
			server.state.end = 'failed'
			server.state.reason = 'protected'
			return { ...run!, state: 'failed', reason: 'protected' }
		})
		await job.start(pictures('Rome', 3, 1), NAMES)

		expect(job.phase.value).toBe('failed')
		expect(job.lines.value).toEqual(['Not moved', 'Deleting and moving is turned off by the administrator.'])
		expect([job.progress.value.moved, job.progress.value.failed]).toEqual([1, 2])
	})

	// spec: DELETE-005.46
	it('takes up a running run after a reload and steps it to its end', async () => {
		const server = fakeRejectsRun(2)
		await server.api.start(pictures('Rome', 4, 1))
		await server.api.step(0)
		const { job, hooks } = setup(server)

		await job.adopt()

		expect(hooks.run.status).toHaveBeenCalledWith(0, true)
		expect(vi.mocked(hooks.run.step).mock.calls.map(([after]) => after)).toEqual([2])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.total]).toEqual(['done', 4, 4])
		expect(hooks.ended).toHaveBeenCalledTimes(1)
	})

	// spec: DELETE-005.46
	it('shows a run that ended while no page was open without announcing it, and nothing without a run', async () => {
		const server = fakeRejectsRun(10)
		const none = setup(server)
		await none.job.adopt()
		expect(none.job.phase.value).toBe(null)

		await server.api.start(pictures('Rome', 2, 1))
		await server.api.step(0)
		const { job, hooks } = setup(server)
		await job.adopt()

		expect([job.phase.value, job.lines.value[0]]).toEqual(['done', 'Moved 2 photos to trash'])
		expect(hooks.announce).not.toHaveBeenCalled()
		expect(hooks.run.step).not.toHaveBeenCalled()
	})

	// spec: DELETE-005.46
	it('says so when the server cannot be reached, asks again after a wait and goes on', async () => {
		const server = fakeRejectsRun(10)
		const { job, hooks } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		const problems: string[][] = []
		vi.mocked(server.api.step).mockRejectedValueOnce(new Error('offline')).mockImplementation(async (after) => {
			problems.push([...job.panel.value.problems])
			return step(after)
		})
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(problems).toEqual([['Cannot reach the server. The run goes on there; honeycomb asks again.']])
		expect(hooks.wait).toHaveBeenCalledWith(10)
		expect([job.phase.value, job.panel.value.problems]).toEqual(['done', []])
	})

	// spec: DELETE-005.45
	it('polls after a wait while another worker holds the run and moves nothing', async () => {
		const server = fakeRejectsRun(10)
		const { job, hooks } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => ({ ...(await server.api.status(after, false))! })).mockImplementation(step)
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect(hooks.wait).toHaveBeenCalledWith(2)
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.27
	it('a second delete joins the running run: one job, the total grows, a picture already in it is not added twice', async () => {
		const server = fakeRejectsRun(1)
		const { job, jobs } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		let joined = false
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			if (!joined) {
				joined = true
				await job.start(pictures('Milan', 2, 2), NAMES)
			}
			return step(after)
		})
		await job.start(pictures('Rome', 2, 1), NAMES)
		await flushPromises()

		expect([jobs.rows.value.length, job.progress.value.total, server.state.log]).toEqual([1, 3, [1, 2, 3]])
		expect(job.phase.value).toBe('done')
	})

	// spec: DELETE-005.19
	it('restores what moved from the panel and ends Restored, naming what could not come back', async () => {
		const { job, hooks } = setup(fakeRejectsRun(10), { restore: vi.fn(async (request: readonly RestoreRequest[]) => request.map((picture) => ('files' in picture ? picture.files : picture).map((fileId) => ({ fileId, result: fileId === 2 ? 'conflict' : 'restored' })))) })
		await job.start(pictures('Rome', 2, 1), NAMES)
		await job.restore()

		expect(hooks.restore).toHaveBeenCalledWith([[1], [2]])
		expect(job.phase.value).toBe('restored')
		expect(job.panel.value.problems).toEqual([expect.stringMatching(/^IMG_2\.JPG: /)])
	})

	// spec: DELETE-006.13
	it('restores a RAW naming the JPEG it kept, so it takes back the JPEG\'s flag', async () => {
		const { job, hooks } = setup(fakeRejectsRun(10))
		await job.start([{ ...pictures('Rome', 1, 1)[0]!, keep: [7] }, ...pictures('Rome', 1, 2)], NAMES)
		await job.restore()

		expect(hooks.restore).toHaveBeenCalledWith([{ files: [1], keep: [7] }, [2]])
	})

	// spec: DELETE-005.19
	it('says so when the restore fails and keeps Restore', async () => {
		const { job } = setup(fakeRejectsRun(10), { restore: vi.fn(async () => {
			throw new Error('offline')
		}) })
		await job.start(pictures('Rome', 1, 1), NAMES)
		await job.restore()

		expect(job.phase.value).toBe('done')
		expect(job.panel.value.problems).toHaveLength(1)
	})

	// spec: DELETE-005.25
	it('Hide leaves the run under Background jobs, and opening it there shows the strip and the panel again', async () => {
		const { job, jobs } = setup(fakeRejectsRun(10))
		await job.start(pictures('Rome', 1, 1), NAMES)
		job.hide()
		expect([job.hidden.value, jobs.rows.value.length]).toEqual([true, 1])
		jobs.open('trash')
		expect([job.hidden.value, job.expanded.value]).toEqual([false, true])
	})

	// spec: DELETE-005.46
	it('leaves the strip when the server no longer knows the run, as after a Close on another device', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(step).mockImplementation(async () => null)
		await job.start(pictures('Rome', 3, 1), NAMES)

		expect(job.phase.value).toBe(null)
	})

	it('shows nothing before a start', () => {
		const { job } = setup()
		expect([job.phase.value, job.lines.value, job.job.row(), job.markOf([1])]).toEqual([null, ['', ''], null, null])
	})
})
