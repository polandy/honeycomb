// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { TrashResponseFile } from '../../src/logic/trash-report.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useJobs } from '../../src/shared/jobs.ts'
import { logger } from '../../src/shared/logger.ts'
import { allTrashed, flow, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'
import { fakeScheduler } from './fake-scheduler.ts'

const ONE_PICTURE = { pictures: 1, files: 500 }

/** A trash endpoint whose requests wait for the test to answer them, in order. */
function held() {
	const pending: ((answer?: Promise<TrashResponseFile[][]>) => void)[] = []
	const answer = (request: { fileId: number }[][]) => new Promise<TrashResponseFile[][]>((resolve) => {
		pending.push((custom) => void (custom ?? allTrashed(request)).then(resolve))
	})
	return { pending, answer }
}

afterEach(() => vi.restoreAllMocks())

describe('useDeleteFlow: the run', () => {
	// spec: DELETE-002.13
	it('shows the run with 0 of N in the frame of the press, before any await', () => {
		const { deleting } = flow(held().answer, ONE_PICTURE, () => new Promise(() => {}))
		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		void deleting.confirm()
		expect([deleting.busy.value, deleting.run.value?.phase, deleting.progress.value]).toEqual([true, 'preparing', { done: 0, total: 3 }])
	})

	// spec: DELETE-002.42
	it('takes each photo out of the grid when its answer arrives and spins on the next one', async () => {
		const { answer, pending } = held()
		const { deleting, pictures } = flow(answer, ONE_PICTURE)
		deleting.summarise([PAIR!, SINGLE!])
		const done = deleting.confirm()
		await flushPromises()
		expect([deleting.markOf(PAIR!), deleting.markOf(SINGLE!), deleting.markOf(OTHER!)]).toEqual(['current', 'pending', null])
		pending.shift()!()
		await flushPromises()
		expect(pictures.value).toEqual([SINGLE, OTHER])
		expect(deleting.markOf(SINGLE!)).toBe('current')
		expect(deleting.run.value?.recent).toEqual(['IMG_1'])
		pending.shift()!()
		await done
		expect(pictures.value).toEqual([OTHER])
		expect(deleting.markOf(SINGLE!)).toBeNull()
	})

	// spec: DELETE-002.42
	it('keeps a failed photo with the Not moved mark until the report closes', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { deleting } = flow(async (request) => request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'locked' }))))
		deleting.summarise([SINGLE!])
		await deleting.confirm()
		expect(deleting.markOf(SINGLE!)).toBe('failed')
		deleting.close()
		expect(deleting.markOf(SINGLE!)).toBeNull()
	})

	// spec: DELETE-002.44
	it('stops after the request in flight, sends nothing further and offers the remaining photos', async () => {
		const { answer, pending } = held()
		const { deleting, pictures, sent, toasts } = flow(answer, ONE_PICTURE)
		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		const done = deleting.confirm()
		await flushPromises()
		deleting.stop()
		expect(deleting.run.value?.phase).toBe('stopping')
		pending.shift()!()
		await done
		expect(sent).toHaveLength(1)
		expect(pictures.value).toEqual([SINGLE, OTHER])
		expect(deleting.run.value?.phase).toBe('stopped')
		const dialog = deleting.dialog.value
		expect(dialog?.kind === 'report' && dialog.report.failed.map(({ result }) => result)).toEqual(['notSent', 'notSent'])
		expect(toasts).toEqual(['Stopped: moved 1 of 3 photos to trash'])
		expect(deleting.busy.value).toBe(false)
	})

	// spec: DELETE-002.44
	it('counts a stopped resend after the permanent warning by its own photos only', async () => {
		const { answer, pending } = held()
		const { deleting, toasts } = flow(answer, ONE_PICTURE)
		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		const first = deleting.confirm()
		await flushPromises()
		pending.shift()!()
		await flushPromises()
		pending.shift()!(Promise.resolve([[{ fileId: 4, result: 'tooLarge' }]]))
		await flushPromises()
		pending.shift()!(Promise.resolve([[{ fileId: 5, result: 'tooLarge' }]]))
		await first
		expect(deleting.dialog.value).toMatchObject({ kind: 'permanent' })

		const resend = deleting.confirm()
		await flushPromises()
		deleting.stop()
		pending.shift()!(Promise.resolve([[{ fileId: 4, result: 'deleted' }]]))
		await resend

		expect(toasts.at(-1)).toContain('Stopped: moved 1 of 2 photos to trash')
		expect(deleting.run.value).toMatchObject({ phase: 'stopped', done: 1, total: 2 })
	})

	// spec: DELETE-002.47
	it('says it is stalled after the stall timer fires and drops the note with the next answer', async () => {
		const { answer, pending } = held()
		const scheduler = fakeScheduler()
		const { deleting } = flow(answer, ONE_PICTURE, undefined, undefined, undefined, { schedule: scheduler.schedule })
		deleting.summarise([PAIR!, SINGLE!])
		const done = deleting.confirm()
		await flushPromises()
		expect(deleting.stalled.value).toBe(false)
		expect(scheduler.timers.at(-1)!.ms).toBe(10_000)
		scheduler.fire()
		expect(deleting.stalled.value).toBe(true)
		pending.shift()!()
		await flushPromises()
		expect(deleting.stalled.value).toBe(false)
		pending.shift()!()
		await done
		expect(scheduler.timers.every((timer) => timer.cancelled)).toBe(true)
	})

	// spec: DELETE-002.43
	it('runs in the background as the job Moving to trash and ends in a toast with Open trash bin', async () => {
		const { answer, pending } = held()
		const jobs = useJobs()
		const { deleting, toasts, actions } = flow(answer, ONE_PICTURE, undefined, undefined, undefined, { jobs })
		expect(jobs.rows.value).toEqual([])
		deleting.summarise([PAIR!, SINGLE!])
		const done = deleting.confirm()
		await flushPromises()
		deleting.keepWorking()
		expect(deleting.visible.value).toBe(false)
		expect(jobs.rows.value).toMatchObject([{ kind: 'trash', title: 'Moving to trash', status: 'running', done: 0, total: 2 }])
		pending.shift()!()
		await flushPromises()
		expect(jobs.rows.value[0]).toMatchObject({ done: 1 })
		pending.shift()!()
		await done
		expect(jobs.rows.value[0]).toMatchObject({ status: 'done', done: 2 })
		expect(toasts).toEqual(['Moved 2 photos · 3 files · 4 kB freed to the Nextcloud trash bin'])
		expect(actions).toEqual(['Open trash bin'])
		jobs.dismiss('trash')
		expect(jobs.rows.value).toEqual([])
	})

	// spec: DELETE-002.43
	it('tells a background run that a permanent delete waits for its decision, with Show report', async () => {
		const { answer, pending } = held()
		const { deleting, errors } = flow(answer, ONE_PICTURE, undefined, undefined, undefined, { jobs: useJobs() })
		deleting.summarise([SINGLE!])
		const done = deleting.confirm()
		await flushPromises()
		deleting.keepWorking()
		pending.shift()!(Promise.resolve([[{ fileId: 4, result: 'tooLarge' }]]))
		await done

		expect(deleting.dialog.value).toMatchObject({ kind: 'permanent' })
		expect(errors).toEqual(['Some files the trash bin would not keep are waiting for your decision'])
	})

	// spec: DELETE-002.43
	it('stops from the job row and shows the run again from Open', async () => {
		const { answer, pending } = held()
		const jobs = useJobs()
		const { deleting } = flow(answer, ONE_PICTURE, undefined, undefined, undefined, { jobs })
		deleting.summarise([PAIR!, SINGLE!])
		const done = deleting.confirm()
		await flushPromises()
		deleting.keepWorking()
		jobs.stop('trash')
		expect(jobs.rows.value[0]).toMatchObject({ status: 'stopping' })
		deleting.showRun()
		expect(deleting.visible.value).toBe(true)
		pending.shift()!()
		await done
		expect(jobs.rows.value[0]).toMatchObject({ status: 'stopped' })
	})

	// spec: DELETE-002.46
	it('ends partial when a later request fails, with the counts of moved, failed and not sent', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const answers = [allTrashed, () => Promise.reject(new Error('Gateway Timeout'))]
		const { deleting, toasts } = flow((request) => answers.shift()!(request), ONE_PICTURE)
		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		await deleting.confirm()
		expect(deleting.run.value?.phase).toBe('partial')
		expect(toasts).toEqual(['Moved 2 files to trash · 1 failed · 1 not sent'])
	})

	// spec: DELETE-002.46
	it('ends failed when no request was answered', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { deleting, errors } = flow(() => Promise.reject(new Error('Bad Gateway')))
		deleting.summarise([PAIR!])
		await deleting.confirm()
		expect(deleting.run.value?.phase).toBe('failed')
		expect(errors).toHaveLength(1)
		expect(deleting.busy.value).toBe(false)
	})
})
