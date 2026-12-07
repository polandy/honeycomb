// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Answer } from './move-fixtures.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { logger } from '../../src/shared/logger.ts'
import { allMoved, moveFlow } from './move-fixtures.ts'

const ONE_PICTURE = { pictures: 1, files: 500 }

/** A move endpoint that holds each request until `release` answers the oldest one. */
function held() {
	const waiting: (() => void)[] = []
	const answer: Answer = (request) => new Promise((resolve) => waiting.push(() => void allMoved()(request).then(resolve)))
	return { answer, release: async () => {
		waiting.shift()!()
		await flushPromises()
	} }
}

afterEach(() => vi.restoreAllMocks())

describe('useMoveFlow: the run', () => {
	// spec: MOVE-004.37
	it('shows 0 of the total and the running state in the same frame as the press, before any await', async () => {
		const { answer, release } = held()
		const { moving, pair, single } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single])
		await flushPromises()

		const running = moving.confirm()

		expect(moving.state.value).toBe('running')
		expect(moving.progress.value).toEqual({ done: 0, total: 2 })
		expect(moving.runText.value).toBe('Moving 0 of 2 photos to Out…')
		await flushPromises()
		await release()
		expect(moving.runText.value).toBe('Moving 1 of 2 photos to Out…')
		await release()
		await running
		expect(moving.state.value).toBeNull()
	})

	// spec: MOVE-004.38
	it('stops after the request in flight, sends no more and ends stopped with the rest not sent', async () => {
		const { answer, release } = held()
		const { moving, pair, single, sunset, sent, toasts, errors, errorActions } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single, sunset])
		await flushPromises()
		const running = moving.confirm()
		await flushPromises()

		moving.stop()

		expect(moving.state.value).toBe('stopping')
		expect(moving.runText.value).toBe('Stopping… finishing the current batch')
		await release()
		await running

		expect(sent).toHaveLength(1)
		expect(errors).toEqual(['Stopped: moved 1 of 3 photos to Out'])
		expect(errorActions.at(-1)).toMatchObject({ label: 'Undo' })
		expect(toasts).toEqual([])
		expect(moving.report.value!.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'notSent'], [5, 'notSent']])
		expect(moving.state.value).toBeNull()
	})

	// spec: MOVE-004.38
	it('ends done, not stopped, when Stop came after the last request was sent', async () => {
		const { answer, release } = held()
		const { moving, pair, toasts, errors } = moveFlow(answer, { recent: ['/Out'] })
		moving.open([pair])
		await flushPromises()
		const running = moving.confirm()
		await flushPromises()

		moving.stop()
		await release()
		await running

		expect(errors).toEqual([])
		expect(toasts.at(-1)!.message).toBe('Moved IMG_1 to Out')
	})

	// spec: MOVE-004.40
	it('ends partial with an error toast with Undo and sends exactly the failed and unsent files again by Retry', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		let calls = 0
		const { moving, pair, single, sunset, sent, errors, errorActions, toasts } = moveFlow(async (request) => {
			calls++
			if (calls === 2) {
				throw new Error('boom')
			}
			return allMoved()(request)
		}, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single, sunset])
		await flushPromises()
		await moving.confirm()

		expect(errors).toEqual(['Moved 2 files to Out · 1 failed · 1 not sent'])
		expect(errorActions.at(-1)).toMatchObject({ label: 'Undo' })
		expect(moving.report.value).not.toBeNull()

		await moving.retry()

		expect(sent.slice(2).map((request) => request.map((files) => files.map(({ fileId }) => fileId)))).toEqual([[[4]], [[5]]])
		expect(moving.report.value).toBeNull()
		expect(toasts.at(-1)!.message).toBe('Moved 3 photos to Out')
	})

	// spec: MOVE-004.38
	it('counts a stop during Retry against the whole move, not the retry alone', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { answer, release } = held()
		let calls = 0
		const { moving, pair, single, sunset, errors } = moveFlow(async (request) => {
			calls++
			if (calls === 2) {
				throw new Error('boom')
			}
			return calls === 1 ? allMoved()(request) : answer(request)
		}, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single, sunset])
		await flushPromises()
		await moving.confirm()
		const retrying = moving.retry()
		await flushPromises()

		moving.stop()
		await release()
		await retrying

		expect(errors.at(-1)).toBe('Stopped: moved 2 of 3 photos to Out')
		expect(moving.job.row()).toMatchObject({ status: 'stopped' })
	})

	// spec: MOVE-004.40
	it('ends the retry failed and keeps both reports when its first request throws', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		let calls = 0
		const { moving, pair, single, sunset, errors } = moveFlow(async (request) => {
			calls++
			if (calls >= 2) {
				throw new Error('boom')
			}
			return allMoved()(request)
		}, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single, sunset])
		await flushPromises()
		await moving.confirm()

		await moving.retry()

		expect(errors).toHaveLength(3)
		expect(moving.job.row()).toMatchObject({ status: 'failed' })
		expect(moving.state.value).toBeNull()
		expect(moving.busy.value).toBe(false)
	})

	// spec: MOVE-004.40
	it('offers nothing to retry without a report', async () => {
		const { moving, sent } = moveFlow()

		await moving.retry()

		expect(sent).toEqual([])
	})

	// spec: MOVE-004.40
	it('says no answer in time and offers Reload folder when a request got no answer', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		let calls = 0
		const { moving, pair, single, errors, errorActions, reloads } = moveFlow(async (request) => {
			calls++
			return calls === 1 ? allMoved()(request) : Promise.reject(new RequestTimeoutError(90_000))
		}, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single])
		await flushPromises()

		await moving.confirm()

		expect(errors).toEqual(['Moved 2 files to Out · 1 failed. No answer in time: it may have run on the server'])
		expect(errorActions.at(-1)!.label).toBe('Reload folder')
		errorActions.at(-1)!.run()
		expect(reloads).toEqual([true])
	})

	// spec: MOVE-004.40
	it('ends failed and moves nothing when the first request fails', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { moving, pair, errors, pictures } = moveFlow(() => Promise.reject(new Error('boom')), { recent: ['/Out'] })
		moving.open([pair])
		await flushPromises()

		await moving.confirm()

		expect(errors).toEqual(['Could not move the photos; reload the folder to see what changed.'])
		expect(pictures.value).toContain(pair)
		expect(moving.state.value).toBeNull()
		expect(moving.inFlight.value.size).toBe(0)
	})
})

describe('useMoveFlow: in the background', () => {
	// spec: MOVE-004.39
	it('closes the dialog, lists the run as a job with its counts and keeps its end as a row until dismissed', async () => {
		const { answer, release } = held()
		const { moving, pair, single, toasts } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single])
		await flushPromises()
		expect(moving.job.row()).toBeNull()
		const running = moving.confirm()
		await flushPromises()
		expect(moving.job.row()).toBeNull()

		moving.background()

		expect(moving.pictures.value).toBeNull()
		expect(moving.job.row()).toEqual({ title: 'Moving photos', status: 'running', done: 0, total: 2, detail: 'Moving 0 of 2 photos to Out…' })
		await release()
		expect(moving.job.row()).toMatchObject({ done: 1, total: 2 })
		await release()
		await running

		expect(moving.job.row()).toMatchObject({ status: 'done', done: 2, total: 2, detail: 'Moved 2 photos to Out' })
		expect(toasts.at(-1)!.message).toBe('Moved 2 photos to Out')
		moving.job.dismiss()
		expect(moving.job.row()).toBeNull()
	})

	// spec: MOVE-004.39
	it('stops from the job row and keeps the report for its Open instead of opening it over other work', async () => {
		const { answer, release } = held()
		const { moving, pair, single, errors } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair, single])
		await flushPromises()
		const running = moving.confirm()
		await flushPromises()
		moving.background()

		moving.job.stop()
		expect(moving.job.row()).toMatchObject({ status: 'stopping' })
		await release()
		await running

		expect(errors).toEqual(['Stopped: moved 1 of 2 photos to Out'])
		expect(moving.report.value).toBeNull()
		expect(moving.job.row()).toMatchObject({ status: 'stopped' })
		moving.job.open?.()
		expect(moving.report.value!.failed).toHaveLength(1)
	})

	// spec: MOVE-004.39
	it('runs one move at a time', async () => {
		const { answer, release } = held()
		const { moving, pair, single, toasts } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair])
		await flushPromises()
		const running = moving.confirm()
		await flushPromises()
		moving.background()

		moving.open([single])

		expect(moving.pictures.value).toBeNull()
		expect(toasts.at(-1)!.message).toBe('Moving is running')
		await release()
		await running
	})
})

describe('useMoveFlow: a background move that fails', () => {
	// spec: MOVE-004.40
	it('keeps a failed job row when the first request throws', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const failing = Object.assign(new Error('Forbidden'), { response: { status: 403, data: { error: 'protected' } } })
		const { answer, release } = held()
		const { moving, pair, errors } = moveFlow(async (request) => {
			await answer(request)
			throw failing
		}, { recent: ['/Out'], chunks: ONE_PICTURE })
		moving.open([pair])
		await flushPromises()
		const running = moving.confirm()
		await flushPromises()
		moving.background()

		await release()
		await running

		expect(errors).toEqual(['Deleting and moving is turned off by the administrator.'])
		expect(moving.job.row()).toMatchObject({ status: 'failed', detail: 'Deleting and moving is turned off by the administrator.' })
	})
})

describe('useMoveFlow: photos in flight', () => {
	// spec: MOVE-004.41
	it('holds the pictures in flight while the move runs, names the conflict for them and clears them at the end', async () => {
		const { answer, release } = held()
		const { moving, pair, single, sunset } = moveFlow(answer, { recent: ['/Out'], chunks: ONE_PICTURE })
		expect(moving.conflict([pair])).toBeNull()
		moving.open([pair, single])
		await flushPromises()
		const running = moving.confirm()

		expect([...moving.inFlight.value]).toEqual([pair, single])
		expect(moving.blockedReason.value).toBe('Moving is running')
		expect(moving.conflict([pair, sunset])).toBe('Moving is running')
		expect(moving.conflict([sunset])).toBeNull()
		await flushPromises()
		await release()
		await release()
		await running

		expect(moving.inFlight.value.size).toBe(0)
		expect(moving.blockedReason.value).toBeNull()
	})
})
