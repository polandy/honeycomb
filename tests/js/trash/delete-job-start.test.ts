// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { SkipReason } from '../../../src/logic/fresh-check.ts'
import type { PlannedDelete } from '../../../src/trash/delete-start.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FlagsStillSavingError } from '../../../src/logic/timed-request.ts'
import { STALL_MS } from '../../../src/shared/feedback.ts'
import { logger } from '../../../src/shared/logger.ts'
import { answeredError, NAMES, pictures, setup, unansweredError } from './delete-job-fixtures.ts'
import { fakeRejectsRun } from './fake-rejects-run.ts'

/** The ids of the pictures each call of a run's `start` or `add` carried. */
const sentIds = (call: unknown) => vi.mocked(call as (pictures: readonly QueuedPicture[]) => unknown).mock.calls.map(([sent]) => sent.map(({ id }) => id))

/** A plan of the pictures, with `skipped` left out for a reason. */
function planOf(sent: readonly QueuedPicture[], skipped: readonly (readonly [QueuedPicture, SkipReason])[] = []): () => Promise<PlannedDelete> {
	return async () => ({ pictures: sent, names: NAMES, skipped: skipped.map(([picture, reason]) => ({ picture, reason })) })
}

/** An error of the server with its code. */
const coded = (status: number, error: string) => Object.assign(new Error(error), { isAxiosError: true, response: { status, data: { error } } })

beforeEach(() => {
	vi.spyOn(logger, 'error').mockImplementation(() => {})
	vi.spyOn(logger, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('a grid delete joins the server run', () => {
	// spec: DELETE-002.13, DELETE-002.34
	it('shows the run in the frame of the press, asks before leaving only until the server holds it, and marks nothing while it checks', async () => {
		const { job, server } = setup()
		let checked = () => {}
		const plan = planOf(pictures('Rome', 2, 1))
		const started = job.startPlanned(pictures('Rome', 2, 1), () => new Promise((resolve) => {
			checked = () => resolve(plan())
		}))

		expect([job.phase.value, job.lines.value[0], job.starting.value, job.markOf([1])]).toEqual(['checking', 'Checking the photos…', true, null])
		await flushPromises()
		expect(server.api.start).not.toHaveBeenCalled()
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			expect(job.starting.value).toBe(false)
			expect([job.markOf([1]), job.markOf([2])]).toEqual(['moving', 'queued'])
			return server.api.status(after, false)
		})
		checked()
		await started

		expect([job.phase.value, job.starting.value]).toEqual(['done', false])
	})

	// spec: DELETE-002.49, DELETE-005.27
	it('joins a run that is on: one start, one total, a picture already in it not sent to the trash twice', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			await job.startPlanned(pictures('Milan', 2, 2), planOf(pictures('Milan', 2, 2)))
			return step(after)
		})
		await job.start(pictures('Rome', 2, 1), NAMES)
		await flushPromises()

		expect([job.phase.value, job.progress.value.total, server.state.log]).toEqual(['done', 3, [1, 2, 3]])
	})

	// spec: DELETE-005.27
	it('sends two deletes confirmed at once one after the other, each photo once', async () => {
		const server = fakeRejectsRun(10)
		const { job } = setup(server)

		await Promise.all([job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1))), job.startPlanned(pictures('Milan', 2, 3), planOf(pictures('Milan', 2, 3)))])
		await flushPromises()

		expect([sentIds(server.api.start), sentIds(server.api.add)]).toEqual([[[1, 2]], [[3, 4]]])
		expect(server.state.runs).toBe(1)
		expect([...server.state.log].sort()).toEqual([1, 2, 3, 4])
	})

	// spec: DELETE-002.16
	it('sends only what the check passed, and counts and names what it left out', async () => {
		const { job, server } = setup()
		const [gone, kept] = pictures('Rome', 2, 1)

		await job.startPlanned([gone!, kept!], planOf([gone!], [[kept!, 'notRejected']]))

		expect(sentIds(server.api.start)).toEqual([[1]])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.skipped]).toEqual(['done', 1, 1])
		expect(job.lines.value[1]).toContain('1 photo skipped')
		expect(job.panel.value.problems).toEqual(['IMG_2.JPG: No longer rejected'])
	})

	// spec: DELETE-002.16
	it('sends nothing when every photo was left out, and ends without Try again', async () => {
		const { job, server, hooks } = setup()
		const all = pictures('Rome', 2, 1)

		await job.startPlanned(all, planOf([], all.map((picture) => [picture, 'unlisted'] as const)))

		expect(server.api.start).not.toHaveBeenCalled()
		expect([job.phase.value, job.lines.value, job.actions.value]).toEqual(['failed', ['Not moved', '2 photos skipped'], ['close']])
		expect(hooks.answered).not.toHaveBeenCalled()
	})

	// spec: DELETE-002.44
	it('Stop while the photos are still checked sends nothing', async () => {
		const { job, server } = setup()
		let checked = () => {}
		const plan = planOf(pictures('Rome', 2, 1))
		const started = job.startPlanned(pictures('Rome', 2, 1), () => new Promise((resolve) => {
			checked = () => resolve(plan())
		}))
		await flushPromises()

		job.stop()
		expect(job.phase.value).toBe('stopping')
		checked()
		await started

		expect(server.api.start).not.toHaveBeenCalled()
		expect([job.phase.value, job.lines.value[0], job.actions.value]).toEqual(['stopped', 'Stopped: moved 0 of 2', ['close']])
	})
})

describe('a grid delete that cannot start', () => {
	// spec: DELETE-002.11, DELETE-002.31, DELETE-002.38
	it.each([
		['the trash bin is off', coded(409, 'trash-bin-disabled'), 'The Nextcloud trash bin is off, and honeycomb deletes only into the trash bin'],
		['the server refuses it', answeredError(500), 'The server did not take the delete, so nothing moved'],
	])('moves nothing and says why when %s', async (_, error, reason) => {
		const { job, server, hooks } = setup()
		vi.mocked(server.api.start).mockRejectedValueOnce(error)

		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))

		expect([job.phase.value, job.lines.value]).toEqual(['failed', ['Not moved', `2 photos failed: ${reason}`]])
		expect(hooks.answered).not.toHaveBeenCalled()
		expect(server.api.step).not.toHaveBeenCalled()
		expect([job.markOf([1]), job.markOf([2])]).toEqual(['failed', 'failed'])
	})

	// spec: DELETE-002.31
	it('sends nothing when the flags do not save in time, and Try again sends the same photos', async () => {
		const { job, server } = setup()
		await job.startPlanned(pictures('Rome', 2, 1), vi.fn(planOf(pictures('Rome', 2, 1))).mockRejectedValueOnce(new FlagsStillSavingError()))

		expect(server.api.start).not.toHaveBeenCalled()
		expect(job.lines.value[1]).toBe('2 photos failed: Your flags are still saving, so nothing was deleted. Try again in a moment')
		expect(job.actions.value).toEqual(['retry', 'close'])
		await job.retry()

		expect(sentIds(server.api.start)).toEqual([[1, 2]])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed]).toEqual(['done', 2, 0])
	})

	// spec: DELETE-002.38, DELETE-005.33
	it('offers no Try again when the server says the originals are protected', async () => {
		const { job, server } = setup()
		vi.mocked(server.api.start).mockRejectedValueOnce(coded(403, 'protected'))
		await job.startPlanned(pictures('Rome', 1, 1), planOf(pictures('Rome', 1, 1)))

		expect([job.lines.value[1], job.actions.value]).toEqual(['Deleting and moving is turned off by the administrator.', ['close']])
	})

	// spec: DELETE-002.29, DELETE-005.52
	it('a start whose answer was lost is sent again and doubles nothing', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const start = vi.mocked(server.api.start).getMockImplementation()!
		vi.mocked(server.api.start).mockImplementationOnce(async (sent) => {
			await start(sent)
			throw unansweredError()
		})

		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))

		expect(server.api.start).toHaveBeenCalledTimes(2)
		expect([job.phase.value, server.state.log, job.progress.value.total]).toEqual(['done', [1, 2], 2])
	})

	// spec: DELETE-002.33, DELETE-002.10
	it('while a run is on, keeps the photos that could not join as failed, and Try again joins them to it', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
			await job.startPlanned(pictures('Milan', 1, 3), planOf(pictures('Milan', 1, 3)))
			return step(after)
		})
		await job.start(pictures('Rome', 2, 1), NAMES)

		expect([job.phase.value, server.state.log, job.lines.value[0]]).toEqual(['partial', [1, 2], 'Moved 2 of 3 · 1 failed'])
		await job.retry()

		expect(sentIds(server.api.add)).toEqual([[3], [3]])
		expect([job.phase.value, server.state.log]).toEqual(['done', [1, 2, 3]])
	})
})

describe('a delete whose start did not go through', () => {
	// spec: DELETE-002.10, DELETE-002.31
	it('Try again checks the photos again and leaves out one decided anew since the failure', async () => {
		const { job, server } = setup()
		const [kept, rescued] = pictures('Rome', 2, 1)
		const plan = vi.fn(planOf([kept!], [[rescued!, 'notRejected']])).mockRejectedValueOnce(new FlagsStillSavingError())
		await job.startPlanned([kept!, rescued!], plan)
		await job.retry()

		expect(plan).toHaveBeenCalledTimes(2)
		expect(server.state.log).toEqual([1])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.skipped]).toEqual(['done', 1, 1])
	})

	// spec: DELETE-002.10, DELETE-002.11
	it('Try again after a refused start checks again too', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { job } = setup(server)
		const [kept, picked] = pictures('Rome', 2, 1)
		const plan = vi.fn(planOf([kept!], [[picked!, 'decided']])).mockImplementationOnce(planOf([kept!, picked!]))
		await job.startPlanned([kept!, picked!], plan)
		await job.retry()

		expect(server.state.log).toEqual([1])
	})

	// spec: DELETE-002.10
	it('Try again sends only what failed of a delete, not what its other parts already moved', async () => {
		const server = fakeRejectsRun(1000)
		const { job } = setup(server)
		const many = pictures('Rome', 400, 1)
		vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
		await job.startPlanned(many, planOf(many))
		const first = server.state.log.length
		expect(first).toBeLessThan(400)
		await job.retry()

		expect(server.state.log).toHaveLength(400)
		expect(new Set(server.state.log).size).toBe(400)
	})

	// spec: DELETE-002.10
	it('a library delete saves the waiting decisions before each try, so the server checks what is said now', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { job, hooks } = setup(server)
		await job.start(pictures('Rome', 1, 1), NAMES)
		expect(hooks.flush).toHaveBeenCalledTimes(1)
		vi.mocked(hooks.flush).mockRejectedValueOnce(new FlagsStillSavingError())
		await job.retry()

		expect(server.state.log).toEqual([])
		expect(job.lines.value[1]).toContain('Your flags are still saving')
	})

	// spec: DELETE-002.10
	it('Try again starts a run of its own when another device replaced the one it belonged to', async () => {
		const server = fakeRejectsRun(1000)
		const { job } = setup(server)
		const many = pictures('Rome', 400, 1)
		vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
		await job.startPlanned(many, planOf(many))
		const before = vi.mocked(server.api.start).mock.calls.length
		server.state.id = 'run-elsewhere'
		await job.retry()

		expect(job.phase.value).toBe('done')
		expect(vi.mocked(server.api.start).mock.calls.length).toBe(before + 1)
		expect(server.state.log).toEqual(many.slice(-198).map(({ id }) => id))
	})

	// spec: DELETE-002.29
	it('takes up the run when the server started it but both answers were lost', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const start = vi.mocked(server.api.start).getMockImplementation()!
		const lost = async (sent: readonly QueuedPicture[]) => {
			await start(sent)
			throw unansweredError()
		}
		vi.mocked(server.api.start).mockImplementationOnce(lost).mockImplementationOnce(lost)
		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))

		expect([job.phase.value, server.state.log]).toEqual(['done', [1, 2]])
	})

	// spec: DELETE-002.29
	it('never shows the end of an earlier run of the same photo as that of a start that was lost', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		await job.startPlanned(pictures('Rome', 1, 1), planOf(pictures('Rome', 1, 1)))
		expect(job.phase.value).toBe('done')
		vi.mocked(server.api.start).mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())
		await job.startPlanned(pictures('Rome', 1, 1), planOf(pictures('Rome', 1, 1)))

		expect(job.phase.value).toBe('failed')
		expect(job.lines.value[1]).toBe('1 photo failed: Could not reach the server, so the delete did not start')
	})

	// spec: DELETE-002.29
	it('says the delete may have run when the server cannot be asked either', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		vi.mocked(server.api.start).mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())
		vi.mocked(server.api.status).mockRejectedValueOnce(unansweredError())
		await job.startPlanned(pictures('Rome', 1, 1), planOf(pictures('Rome', 1, 1)))

		expect(job.lines.value[1]).toBe('1 photo failed: No answer in time: it may have run on the server')
	})
})

describe('Stop while a delete is checked', () => {
	/** A plan that waits for `release`. */
	function heldPlan(sent: readonly QueuedPicture[]) {
		let release = () => {}
		const released = new Promise<void>((resolve) => (release = resolve))
		return { release: () => release(), plan: async () => {
			await released
			return planOf(sent)()
		} }
	}

	// spec: DELETE-002.44, DELETE-005.27
	it('holds back that delete only: one confirmed after Stop goes', async () => {
		const { job, server } = setup()
		const first = heldPlan(pictures('Rome', 2, 1))
		const started = job.startPlanned(pictures('Rome', 2, 1), first.plan)
		await job.stop()
		const second = job.startPlanned(pictures('Milan', 1, 3), planOf(pictures('Milan', 1, 3)))
		first.release()
		await Promise.all([started, second])

		expect(server.state.log).toEqual([3])
		expect([job.phase.value, job.lines.value]).toEqual(['done', ['Moved 1 photo to trash', expect.stringMatching(/2 photos skipped$/)]])
		expect(job.panel.value.problems).toEqual(['IMG_1.JPG: Stopped before it was sent', 'IMG_2.JPG: Stopped before it was sent'])
		expect(job.panel.value.stayed).toBe('2 photos stayed in place: you stopped before they were sent.')
	})

	// spec: DELETE-002.44
	it('counts every delete confirmed before Stop as stopped, with nothing sent', async () => {
		const { job, server } = setup()
		const first = heldPlan(pictures('Rome', 2, 1))
		const both = [job.startPlanned(pictures('Rome', 2, 1), first.plan), job.startPlanned(pictures('Milan', 1, 3), planOf(pictures('Milan', 1, 3)))]
		await job.stop()
		first.release()
		await Promise.all(both)

		expect(server.api.start).not.toHaveBeenCalled()
		expect([job.phase.value, job.lines.value]).toEqual(['stopped', ['Stopped: moved 0 of 3', '3 rejected photos not moved']])
	})

	// spec: DELETE-002.44, DELETE-002.10
	it('still offers Try again for photos that failed before Stop held others back', async () => {
		const { job } = setup()
		let fail = () => {}
		const failing = new Promise<PlannedDelete>((_, reject) => (fail = () => reject(new FlagsStillSavingError())))
		const both = [job.startPlanned(pictures('Rome', 1, 1), () => failing), job.startPlanned(pictures('Milan', 1, 3), planOf(pictures('Milan', 1, 3)))]
		await job.stop()
		fail()
		await Promise.all(both)

		expect([job.phase.value, job.actions.value]).toEqual(['failed', ['retry', 'close']])
	})

	// spec: DELETE-002.44, DELETE-005.27
	it('neither marks a held-back photo nor calls a later run stopped for it', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const held = heldPlan(pictures('Milan', 1, 5))
		const step = vi.mocked(server.api.step).getMockImplementation()!
		const joined: Promise<void>[] = []
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			joined.push(job.startPlanned(pictures('Milan', 1, 5), held.plan))
			await job.stop()
			joined.push(job.startPlanned(pictures('Oslo', 1, 9), planOf(pictures('Oslo', 1, 9))))
			held.release()
			await flushPromises()
			expect([job.markOf([5]), job.markOf([9])]).toEqual([null, 'queued'])
			return step(after)
		})
		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))
		await Promise.all(joined)

		expect([...server.state.answers].filter(([, files]) => files[0]!.result === 'trashed').map(([id]) => id)).toEqual([9])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.skipped]).toEqual(['done', 1, 3])
	})

	// spec: DELETE-002.44
	it('counts the photos of a delete it held back beside a running run as not moved', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const held = heldPlan(pictures('Milan', 2, 5))
		const step = vi.mocked(server.api.step).getMockImplementation()!
		let joined = Promise.resolve()
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			const answer = await step(after)
			joined = job.startPlanned(pictures('Milan', 2, 5), held.plan)
			await job.stop()
			held.release()
			await flushPromises()
			return answer
		})
		await job.startPlanned(pictures('Rome', 3, 1), planOf(pictures('Rome', 3, 1)))
		await joined

		expect(server.state.log).toEqual([1])
		expect([job.phase.value, job.lines.value]).toEqual(['stopped', ['Stopped: moved 1 of 5', '4 rejected photos not moved']])
	})
})

describe('a grid delete under way', () => {
	// spec: DELETE-002.11, DELETE-002.33
	it('says why a start was refused once per folder, not once per photo', async () => {
		const server = fakeRejectsRun(1)
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { job } = setup(server)
		await job.startPlanned(pictures('Rome', 3, 1), planOf(pictures('Rome', 3, 1)))

		expect(job.panel.value.problems).toEqual([])
		expect(job.panel.value.folders.map(({ cause }) => cause)).toEqual([expect.stringMatching(/^3 photos: The server did not take the delete, so nothing moved/)])
	})

	// spec: DELETE-002.9, DELETE-002.18
	it('names the sidecar another program changed, not the photo it kept in place', async () => {
		const { job } = setup(fakeRejectsRun(1, { 2: 'changed' }))
		const [photo] = pictures('Rome', 1, 1)
		const pair = { ...photo!, files: [{ fileId: 1, etag: 'etag-1' }, { fileId: 2, etag: 'etag-2' }] }
		await job.startPlanned([pair], async () => ({ ...await planOf([pair])(), names: new Map([[1, 'IMG_1.jpg'], [2, 'IMG_1.jpg.xmp']]) }))

		expect(job.panel.value.problems).toEqual([expect.stringMatching(/^IMG_1\.jpg\.xmp: File changed since the folder was listed/)])
	})

	// spec: DELETE-002.42, DELETE-002.49
	it('a photo rescued while its run is on stays, is told as no longer rejected and is never told as gone', async () => {
		const results: Record<number, string> = {}
		const server = fakeRejectsRun(1, results)
		const { job, hooks } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			results[2] = 'decisionChanged'
			return step(after)
		})
		await job.startPlanned(pictures('Rome', 3, 1), planOf(pictures('Rome', 3, 1)))

		expect(vi.mocked(hooks.answered).mock.calls.flatMap(([files]) => files.map(({ fileId }) => fileId))).toEqual([1, 3])
		expect([job.phase.value, job.panel.value.problems]).toEqual(['done', ['IMG_2.JPG: No longer rejected']])
	})

	// spec: DELETE-002.9, DELETE-002.42
	it('tells only the member that went, keeps the photo marked Not moved until Close, and ends partial', async () => {
		const pair: QueuedPicture = { id: 1, folder: 'Rome', files: [{ fileId: 1, etag: 'a' }, { fileId: 2, etag: 'b' }], bytes: 2 }
		const { job, hooks } = setup(fakeRejectsRun(1, { 2: 'locked' }))
		await job.startPlanned([pair], planOf([pair]))

		expect(vi.mocked(hooks.answered).mock.calls).toEqual([[[{ fileId: 1, result: 'trashed' }]]])
		expect([job.phase.value, job.markOf([2]), job.actions.value]).toEqual(['partial', 'failed', ['retry', 'close']])
		expect(job.panel.value.problems).toEqual(['IMG_2.JPG: File is locked (another process is writing to it)'])
		job.close()
		expect(job.markOf([2])).toBeNull()
	})

	// spec: DELETE-002.47
	it('says after 10 s without an answer that it still works, and takes it back with the next answer', async () => {
		const server = fakeRejectsRun(1)
		const { job, timers } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		let answer = () => {}
		vi.mocked(server.api.step).mockImplementationOnce((after) => new Promise((resolve) => {
			answer = () => resolve(step(after))
		}))
		const lines: string[] = []
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			lines.push(job.lines.value[1])
			return step(after)
		})
		const started = job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))
		await flushPromises()

		expect(job.panel.value.problems).toEqual([])
		const waiting = timers.timers.at(-1)!
		expect(waiting.ms).toBe(STALL_MS)
		waiting.run()
		expect(job.panel.value.problems).toEqual(['Still working — nothing is lost'])
		answer()
		await started

		expect(lines).toEqual([expect.not.stringContaining('Still working')])
		expect([job.phase.value, job.panel.value.problems]).toEqual(['done', []])
	})

	// spec: DELETE-002.49, DELETE-005.46
	it('takes over the photos another tab added to the run', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			await server.api.start(pictures('Milan', 1, 9))
			return step(after)
		})
		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))

		expect([job.phase.value, job.progress.value.total, job.progress.value.moved]).toEqual(['done', 3, 3])
	})

	// spec: DELETE-002.49, DELETE-005.46
	it('after a reload takes up the run of the grid and moves only its own photos', async () => {
		const server = fakeRejectsRun(1)
		await server.api.start(pictures('Rome', 3, 1))
		await server.api.step(0)
		vi.mocked(server.api.start).mockClear()
		const { job, hooks } = setup(server)

		await job.adopt()

		expect([job.phase.value, server.state.log]).toEqual(['done', [1, 2, 3]])
		expect(hooks.run.start).not.toHaveBeenCalled()
	})

	// spec: DELETE-002.21, DELETE-002.22
	it('asks once per file, and a file refused again after the confirm is reported without a second warning', async () => {
		const server = fakeRejectsRun(10, { 2: 'tooLarge' })
		const { job } = setup(server)
		const permanent = vi.mocked(server.api.permanent).getMockImplementation()!
		vi.mocked(server.api.permanent).mockImplementationOnce(async (ids, after) => {
			const run = await permanent(ids, after)
			server.state.permanent.clear()
			return run
		})
		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))
		expect(job.asking.value).toHaveLength(1)
		job.answerPermanent(true)
		await flushPromises()

		expect(server.api.permanent).toHaveBeenCalledTimes(1)
		expect([job.asking.value, job.panel.value.problems]).toEqual([null, ['IMG_2.JPG: Larger than the trash bin allows']])
	})

	// spec: DELETE-002.21
	it('counts a file deleted for good apart, and never offers or asks to restore it', async () => {
		const { job, hooks } = setup(fakeRejectsRun(10, { 2: 'tooLarge' }))
		await job.startPlanned(pictures('Rome', 2, 1), planOf(pictures('Rome', 2, 1)))
		job.answerPermanent(true)
		await flushPromises()

		expect(job.lines.value).toEqual(['Moved 1 photo to trash', expect.stringMatching(/Restore possible · 1 file deleted permanently$/)])
		expect(job.restoreLabel.value).toBe('Restore 1')
		await job.restore()
		expect(hooks.restore).toHaveBeenCalledWith([[1]])
	})

	// spec: DELETE-002.21
	it('says Deleted permanently without Restore when nothing went to the trash bin', async () => {
		const { job } = setup(fakeRejectsRun(10, { 1: 'noTrashBin' }))
		await job.startPlanned(pictures('Rome', 1, 1), planOf(pictures('Rome', 1, 1)))
		job.answerPermanent(true)
		await flushPromises()

		expect(job.lines.value[0]).toBe('Deleted 1 photo permanently')
		expect(job.lines.value[1]).not.toContain('Restore')
		expect([job.actions.value, job.panel.value.title]).toEqual([['close'], 'Deleted permanently'])
	})

	// spec: DELETE-002.43, DELETE-002.46
	it('restores a chosen photo with the flag it was chosen with, and tells which files are back', async () => {
		const { job, hooks } = setup()
		const chosen = pictures('Rome', 2, 1).map((picture) => ({ ...picture, flag: 'picked' as const }))
		await job.startPlanned(chosen, planOf(chosen))
		await job.restore()

		expect(hooks.restore).toHaveBeenCalledWith([{ files: [1], flag: 'picked' }, { files: [2], flag: 'picked' }])
		expect(hooks.restored).toHaveBeenCalledWith(new Set([1, 2]), new Set(['Rome']))
		expect([job.phase.value, job.lines.value]).toEqual(['restored', ['Restored 2 photos', 'They have their flags back']])
	})
})
