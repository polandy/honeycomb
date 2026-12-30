// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture, RestoreRequest } from '../../../src/logic/delete-queue.ts'
import type { PlannedDelete } from '../../../src/trash/delete-start.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SKIP_REASON } from '../../../src/logic/fresh-check.ts'
import { logger } from '../../../src/shared/logger.ts'
import { answeredError, filesOf, NAMES, pictures, setup, unansweredError } from './delete-job-fixtures.ts'
import { fakeRejectsRun } from './fake-rejects-run.ts'

const ROME = pictures('Rome', 3, 1)
const OSLO = pictures('Oslo', 2, 9)

/** The check that lets exactly `sent` go. */
const planOf = (sent: readonly QueuedPicture[]) => async (): Promise<PlannedDelete> => ({ pictures: sent, names: NAMES, skipped: [] })

/** A check that waits until `release`. */
function heldPlan(sent: readonly QueuedPicture[]) {
	let release = (): void => {}
	const plan = () => new Promise<PlannedDelete>((resolve) => (release = () => resolve({ pictures: sent, names: NAMES, skipped: [] })))
	return { plan, release: () => release() }
}

/** Runs `during` while the server moves the next chunk, before its answer arrives. */
function duringNextStep(server: ReturnType<typeof fakeRejectsRun>, during: () => Promise<unknown> | void) {
	const step = vi.mocked(server.api.step).getMockImplementation()!
	vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
		const answer = await step(after)
		await during()
		return answer
	})
}

beforeEach(() => {
	vi.spyOn(logger, 'error').mockImplementation(() => {})
	vi.spyOn(logger, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('Stop and another delete', () => {
	// spec: DELETE-002.44, DELETE-005.27
	it('a delete confirmed while the run stops moves only its own photos and tells the others as stopped', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		let second = Promise.resolve()
		duringNextStep(server, async () => {
			job.stop()
			await flushPromises()
			second = job.startPlanned(OSLO, planOf(OSLO))
			await flushPromises()
		})

		await job.startPlanned(ROME, planOf(ROME))
		await second
		await flushPromises()

		expect(server.state.log.filter((id) => server.state.answers.get(id)![0]!.result === 'trashed')).toEqual([1, 9, 10])
		expect([job.progress.value.moved, job.progress.value.heldBack, job.progress.value.failed]).toEqual([3, 2, 0])
		expect(job.actions.value).toEqual(['restore', 'close'])
	})

	// spec: DELETE-002.44, DELETE-005.53
	it('Stop between the parts of a large start tells the server at once and sends no further part', async () => {
		const many = pictures('Rome', 600, 1)
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const add = vi.mocked(server.api.add).getMockImplementation()!
		vi.mocked(server.api.add).mockImplementationOnce(async (part, runId) => {
			job.stop()
			return add(part, runId)
		})

		await job.startPlanned(many, planOf(many))
		await flushPromises()

		expect(server.api.add).toHaveBeenCalledTimes(1)
		expect(server.api.stop).toHaveBeenCalled()
		expect([server.state.stop, server.state.log, job.phase.value]).toEqual([true, [], 'stopped'])
		expect(job.progress.value).toMatchObject({ total: 600, moved: 0, failed: 0, heldBack: 600 - server.state.pictures.length })
	})

	// spec: DELETE-002.44, DELETE-002.29
	it('asks the server to stop also when it is unknown whether the start arrived', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		vi.mocked(server.api.start).mockImplementation(async () => {
			job.stop()
			throw unansweredError()
		})
		vi.mocked(server.api.status).mockRejectedValue(unansweredError())

		await job.startPlanned(ROME, planOf(ROME))

		expect(server.api.stop).toHaveBeenCalledTimes(1)
	})
})

describe('Try again of photos the server holds and photos it never got', () => {
	/** A run that ended partial: photo 1 locked on the server, Oslo's start refused; `plan` checks Oslo again. */
	async function partial(plan: () => Promise<PlannedDelete>) {
		const server = fakeRejectsRun(1, { 1: 'locked' })
		const { job } = setup(server)
		let second = Promise.resolve()
		duringNextStep(server, async () => {
			vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
			second = job.startPlanned(OSLO, plan)
			await second
		})
		await job.startPlanned(ROME, planOf(ROME))
		await second
		expect([job.phase.value, job.progress.value.failed]).toEqual(['partial', 3])
		return { server, job }
	}

	// spec: DELETE-005.29, DELETE-002.10
	it('follows the server\'s part to its end also when the check leaves out all of the others', async () => {
		let rescued = false
		const { server, job } = await partial(async () => (rescued ? { pictures: [], names: NAMES, skipped: OSLO.map((picture) => ({ picture, reason: SKIP_REASON.notRejected })) } : planOf(OSLO)()))
		rescued = true

		await job.retry()

		expect(server.state).toMatchObject({ queued: [], end: 'done' })
		expect([job.phase.value, job.markOf([1]), job.progress.value.moved, job.progress.value.skipped]).toEqual(['done', null, 3, 2])
	})

	// spec: DELETE-005.29, DELETE-005.53
	it('follows the server\'s part to its end also when the others are refused again', async () => {
		const { server, job } = await partial(planOf(OSLO))
		vi.mocked(server.api.add).mockRejectedValue(answeredError(500))

		await job.retry()

		expect(server.state).toMatchObject({ queued: [], end: 'done' })
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed, job.actions.value]).toEqual(['partial', 3, 2, ['restore', 'retry', 'close']])
	})
})

describe('Try again after a run the server stopped', () => {
	// spec: DELETE-005.29, DELETE-005.53
	it('starts a run of its own for photos the server never got, as a stopped run takes none', async () => {
		const server = fakeRejectsRun(3)
		const { job } = setup(server)
		let second = Promise.resolve()
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
			second = job.startPlanned(OSLO, planOf(OSLO))
			await second
			await step(after)
			Object.assign(server.state, { stop: true, end: 'stopped' })
			return server.api.status(after, false)
		})
		await job.startPlanned(ROME, planOf(ROME))
		await second
		expect([job.phase.value, job.progress.value.failed]).toEqual(['partial', 2])

		await job.retry()

		expect([server.state.runs, server.state.log, server.state.end]).toEqual([2, [9, 10], 'done'])
		expect([job.phase.value, job.progress.value.moved]).toEqual(['done', 2])
	})
})

describe('a delete confirmed while a restore runs', () => {
	// spec: DELETE-002.13, DELETE-005.19
	it('shows the new run with Stop, not the end of the restore, and still names what did not come back', async () => {
		const server = fakeRejectsRun(1)
		let answerRestore = (): void => {}
		const { job, hooks } = setup(server, { restore: (request: readonly RestoreRequest[]) => new Promise((resolve) => (answerRestore = () => resolve(request.map((picture) => filesOf(picture).map((fileId) => ({ fileId, result: fileId === 2 ? 'conflict' : 'restored' })))))) })
		await job.startPlanned(ROME, planOf(ROME))
		const restoring = job.restore()
		expect(job.phase.value).toBe('restoring')
		const during: unknown[] = []
		duringNextStep(server, async () => {
			answerRestore()
			await restoring
			during.push(job.phase.value, job.actions.value)
		})

		await job.startPlanned(OSLO, planOf(OSLO))

		expect(during).toEqual(['checking', ['stop', 'hide']])
		expect([job.phase.value, job.progress.value.moved]).toEqual(['done', 2])
		expect(job.panel.value.problems).toEqual([expect.stringMatching(/^IMG_2\.JPG: /)])
		expect(hooks.restored).toHaveBeenCalledWith(new Set([1, 3]), new Set(['Rome']))
	})
})

describe('a second delete while it is checked', () => {
	// spec: DELETE-002.13, DELETE-005.26
	it('counts in the strip from the press, unmarked so its sidecars are still written, also when the run before it ends first', async () => {
		const server = fakeRejectsRun(1)
		const { job } = setup(server)
		const oslo = heldPlan(OSLO)
		let second = Promise.resolve()
		const during: unknown[] = []
		duringNextStep(server, () => {
			second = job.startPlanned(OSLO, oslo.plan)
			during.push(job.progress.value.total, job.markOf([9]), job.markOf([2]))
		})
		await job.startPlanned(ROME, planOf(ROME))
		expect(during).toEqual([5, null, 'queued'])
		expect([job.phase.value, job.progress.value.total, job.progress.value.moved, job.actions.value]).toEqual(['running', 5, 3, ['stop', 'hide']])
		oslo.release()
		await second
		await flushPromises()

		expect([job.phase.value, job.progress.value.total, job.progress.value.moved]).toEqual(['done', 5, 5])
		expect([server.state.runs, server.state.log]).toEqual([1, [1, 2, 3, 9, 10]])
	})

	/** Rome's run ended on the server while `OSLO` is still checked by the plan given. */
	async function endedBeside(plan: () => Promise<PlannedDelete>, results: Record<number, string> = {}) {
		const server = fakeRejectsRun(1, results)
		const { job } = setup(server)
		let second = Promise.resolve()
		duringNextStep(server, () => {
			second = job.startPlanned(OSLO, plan)
		})
		await job.startPlanned(ROME, planOf(ROME))
		expect([server.state.end, job.actions.value]).toEqual(['done', ['stop', 'hide']])
		return { server, job, second }
	}

	// spec: DELETE-005.27, DELETE-005.29
	it('joins the run that ended meanwhile, which keeps its failures, Restore and Try again', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan, { 1: 'locked' })

		oslo.release()
		await second

		expect(server.state.runs).toBe(1)
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed, job.markOf([1])]).toEqual(['partial', 4, 1, 'failed'])
		expect(job.actions.value).toEqual(['restore', 'retry', 'close'])
	})

	// spec: DELETE-005.27, DELETE-005.29
	it('joins the run also when it finished on the server before this tab heard of it', async () => {
		const server = fakeRejectsRun(3, { 1: 'locked' })
		const { job } = setup(server)
		let second = Promise.resolve()
		duringNextStep(server, async () => {
			second = job.startPlanned(OSLO, planOf(OSLO))
			await flushPromises()
		})

		await job.startPlanned(ROME, planOf(ROME))
		await second
		await flushPromises()

		expect(server.state.runs).toBe(1)
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed]).toEqual(['partial', 4, 1])
	})

	// spec: DELETE-005.27, DELETE-005.53
	it('starts a run of its own when another device closed the finished one meanwhile', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan)
		server.state.id = ''

		oslo.release()
		await second

		expect([server.state.runs, server.state.log]).toEqual([2, [9, 10]])
		expect([job.phase.value, job.progress.value.moved]).toEqual(['done', 2])
	})

	// spec: DELETE-002.10, DELETE-005.29
	it('Try again sends the photos of a refused start also when the run beside them was closed elsewhere', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan)
		vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))
		oslo.release()
		await second
		server.state.id = ''

		const retried = job.retry()
		await flushPromises()
		oslo.release()
		await retried

		expect(server.state.log).toEqual([9, 10])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed]).toEqual(['done', 2, 0])
	})

	// spec: DELETE-005.14, DELETE-005.27
	it('keeps the question about a file the trash bin would not keep while the other delete joins', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan, { 1: 'noTrashBin' })
		const asked = job.asking.value

		oslo.release()
		await second

		expect(asked).toHaveLength(1)
		expect(job.asking.value).toEqual(asked)
		job.answerPermanent(true)
		await flushPromises()
		expect(server.api.permanent).toHaveBeenCalledWith([1], expect.any(Number))
		expect([job.phase.value, job.progress.value.moved]).toEqual(['done', 5])
	})

	// spec: DELETE-002.44
	it('can still be stopped after the run before it ended, and that end then offers Restore', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan)

		job.stop()
		expect(job.phase.value).toBe('stopping')
		oslo.release()
		await second

		expect(server.api.start).toHaveBeenCalledTimes(1)
		expect(server.state.log).toEqual([1, 2, 3])
		expect([job.phase.value, job.progress.value.moved, job.progress.value.heldBack, job.actions.value]).toEqual(['done', 3, 2, ['restore', 'close']])
	})

	// spec: DELETE-002.16
	it('shows the end of the run before it when the check leaves out all its photos', async () => {
		let settle = (_planned: PlannedDelete): void => {}
		const { job, second } = await endedBeside(() => new Promise((resolve) => (settle = resolve)))

		settle({ pictures: [], names: NAMES, skipped: OSLO.map((picture) => ({ picture, reason: SKIP_REASON.notRejected })) })
		await second

		expect([job.phase.value, job.progress.value.moved, job.progress.value.skipped, job.actions.value]).toEqual(['done', 3, 2, ['restore', 'close']])
	})

	// spec: DELETE-002.11, DELETE-005.29
	it('shows a refused start beside the end of the run before it, with Try again', async () => {
		const oslo = heldPlan(OSLO)
		const { server, job, second } = await endedBeside(oslo.plan)
		vi.mocked(server.api.add).mockRejectedValueOnce(answeredError(500))

		oslo.release()
		await second

		expect([job.phase.value, job.progress.value.moved, job.progress.value.failed, job.actions.value]).toEqual(['partial', 3, 2, ['restore', 'retry', 'close']])
	})

	// spec: DELETE-002.13
	it('counts beside a first delete that is still checked, and the strip does not end while one is', async () => {
		const { job } = setup(fakeRejectsRun(1))
		const rome = heldPlan([])
		const oslo = heldPlan(OSLO)
		const first = job.startPlanned(ROME, rome.plan)
		const second = job.startPlanned(OSLO, oslo.plan)
		expect([job.phase.value, job.progress.value.total]).toEqual(['checking', 5])

		await flushPromises()
		rome.release()
		await first
		expect([job.phase.value, job.progress.value.total]).toEqual(['checking', 2])

		await flushPromises()
		oslo.release()
		await second
		expect([job.phase.value, job.progress.value.moved]).toEqual(['done', 2])
	})
})
