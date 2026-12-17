// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecar, OrphanedTrashJob } from '../../src/logic/orphaned-sidecars.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { JOB_POLL_SECONDS, ORPHANED_SCAN_KEY, useOrphanedSidecars } from '../../src/trash/orphaned-sidecars-run.ts'
import { fakeStorage } from './app-cull.ts'
import { fakeOrphanedJob } from './orphaned-job-fake.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))

const sidecar = (fileId: number, folder = '/P'): OrphanedSidecar => ({ fileId, etag: `etag-${fileId}`, path: `${folder}/s${fileId}.xmp`, size: 10 })

/** An axios error the browser raised without an answer, as for a request that never reached the server. */
const unansweredError = () => Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined })

/** A promise settled by hand, so a test holds a request in flight. */
function gate<T>() {
	let settle!: (value: T) => void
	const promise = new Promise<T>((resolve) => {
		settle = resolve
	})
	return { promise, settle }
}

/** Seams with two pages of orphans under `/P`, the second in `/P/2024`, a server job that trashes all but `notOrphaned`, and an instant wait. */
function seams(notOrphaned: readonly number[] = [], stored: Record<string, string> = {}) {
	const job = fakeOrphanedJob((fileId) => (notOrphaned.includes(fileId) ? 'notOrphaned' : 'trashed'))
	return {
		stored,
		storage: fakeStorage(stored),
		wait: vi.fn(async (_seconds: number) => {}),
		scan: vi.fn(async (_path: string, cursor: string) => (cursor === ''
			? { sidecars: [sidecar(1), sidecar(2)], nextCursor: '/' }
			: { sidecars: [sidecar(3, '/P/2024')], nextCursor: null })),
		...job,
	}
}

/** A run that scanned `count` orphans in `/P`. */
async function found(fake: ReturnType<typeof seams>, count: number) {
	fake.scan.mockImplementation(async () => ({ sidecars: Array.from({ length: count }, (_, index) => sidecar(index + 1)), nextCursor: null }))
	const run = useOrphanedSidecars(fake)
	void run.scan('/P')
	await flushPromises()
	return run
}

describe('useOrphanedSidecars: the scan', () => {
	// spec: XMP-009.11
	it('scans page after page and lists every orphan by folder', async () => {
		const fake = seams()
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()

		expect(fake.scan.mock.calls).toEqual([['/P', ''], ['/P', '/']])
		expect(run.status.value).toBe('done')
		expect(run.phase.value).toBe('scan')
		expect(run.list.value.folders.map(({ path, count }) => [path, count])).toEqual([['/P', 2], ['/P/2024', 1]])
		expect(run.list.value).toMatchObject({ count: 3, size: 30 })
	})

	// spec: XMP-009.20
	it('is running with nothing found from the call, before any answer', () => {
		const fake = seams()
		fake.scan.mockImplementation(() => new Promise(() => {}))
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')

		expect(run.status.value).toBe('running')
		expect(run.locked.value).toBe(true)
		expect(run.scanProgress.value).toEqual({ found: 0, size: 0, folders: 0, current: '/P' })
	})

	// spec: XMP-009.20
	it('counts what was found, its size, its folders and the folder it looks at while pages arrive', async () => {
		const fake = seams()
		const second = gate<{ sidecars: OrphanedSidecar[], nextCursor: null }>()
		fake.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1), sidecar(2)], nextCursor: '/' }))
		fake.scan.mockImplementationOnce(() => second.promise)
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()

		expect(run.status.value).toBe('running')
		expect(run.scanProgress.value).toEqual({ found: 2, size: 20, folders: 1, current: '/' })
		expect(run.job.row()).toMatchObject({ title: 'Sidecar scan', status: 'running', done: 2, total: null })
		second.settle({ sidecars: [sidecar(3, '/P/2024')], nextCursor: null })
		await flushPromises()
		expect(run.scanProgress.value).toMatchObject({ found: 3, folders: 2 })
	})

	// spec: XMP-009.10
	it('sends nothing to the trash bin before the move, nor after a new scan or a drop', async () => {
		const fake = seams()
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()
		void run.scan('/P')
		await flushPromises()
		run.drop()
		await run.move()

		expect(fake.startJob).not.toHaveBeenCalled()
		expect(run.status.value).toBe('idle')
		expect(run.list.value.count).toBe(0)
	})

	// spec: XMP-009.21
	it('ignores a second scan and a drop while a scan runs, so scan and trash never overlap', async () => {
		const fake = seams()
		fake.scan.mockImplementation(() => new Promise(() => {}))
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		void run.scan('/Q')
		run.drop()

		expect(fake.scan).toHaveBeenCalledTimes(1)
		expect(run.status.value).toBe('running')
	})

	// spec: XMP-009.21
	it('pauses after the page in flight, holds the next page and goes on at resume', async () => {
		const fake = seams()
		const first = gate<{ sidecars: OrphanedSidecar[], nextCursor: string }>()
		fake.scan.mockImplementationOnce(() => first.promise)
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		run.pause()
		expect(run.status.value).toBe('pausing')
		first.settle({ sidecars: [sidecar(1)], nextCursor: '/' })
		await flushPromises()

		expect(run.status.value).toBe('paused')
		expect(fake.scan).toHaveBeenCalledTimes(1)
		run.resume()
		await flushPromises()
		expect(run.status.value).toBe('done')
		expect(fake.scan).toHaveBeenCalledTimes(2)
		expect(run.list.value.count).toBe(2)
	})

	// spec: XMP-009.21
	it('stops at once in the UI, keeps the page in flight and ends stopped with what it found', async () => {
		const fake = seams()
		const first = gate<{ sidecars: OrphanedSidecar[], nextCursor: string }>()
		fake.scan.mockImplementationOnce(() => first.promise)
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		run.stop()
		expect(run.status.value).toBe('stopping')
		first.settle({ sidecars: [sidecar(1)], nextCursor: '/' })
		await flushPromises()

		expect(run.status.value).toBe('stopped')
		expect(fake.scan).toHaveBeenCalledTimes(1)
		expect(run.list.value.count).toBe(1)
		expect(fake.stored[ORPHANED_SCAN_KEY]).toBeUndefined()
	})

	// spec: XMP-009.21
	it('stops a paused scan', async () => {
		const fake = seams()
		const run = useOrphanedSidecars(fake)
		void run.scan('/P')
		run.pause()
		await flushPromises()
		expect(run.status.value).toBe('paused')

		run.stop()
		await flushPromises()

		expect(run.status.value).toBe('stopped')
		expect(fake.scan).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-009.20
	it('ends failed when a page does not come, and keeps nothing', async () => {
		const fake = seams()
		fake.scan.mockRejectedValueOnce(new Error('offline'))
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()
		await run.move()

		expect(run.status.value).toBe('failed')
		expect(run.phase.value).toBe('scan')
		expect(run.list.value.count).toBe(0)
		expect(fake.startJob).not.toHaveBeenCalled()
	})

	// spec: XMP-009.22
	it('records the position after each page, and removes it when the scan ends', async () => {
		const fake = seams()
		const second = gate<{ sidecars: OrphanedSidecar[], nextCursor: null }>()
		fake.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1)], nextCursor: '/' }))
		fake.scan.mockImplementationOnce(() => second.promise)
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()
		expect(JSON.parse(fake.stored[ORPHANED_SCAN_KEY]!)).toMatchObject({ path: '/P', cursor: '/', sidecars: [{ fileId: 1 }] })
		second.settle({ sidecars: [], nextCursor: null })
		await flushPromises()

		expect(fake.stored[ORPHANED_SCAN_KEY]).toBeUndefined()
	})

	// spec: XMP-009.22
	it('offers the scan a reload cut off, shows it as a stopped job and goes on from its cursor with what was found', async () => {
		const first = seams()
		first.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1)], nextCursor: '/' }))
		first.scan.mockImplementationOnce(() => new Promise(() => {}))
		void useOrphanedSidecars(first).scan('/P')
		await flushPromises()

		const after = seams([], first.stored)
		const run = useOrphanedSidecars(after)

		expect(run.interrupted.value).toMatchObject({ path: '/P', cursor: '/' })
		expect(run.status.value).toBe('idle')
		expect(run.job.row()).toMatchObject({ title: 'Sidecar scan', status: 'stopped', done: 1, total: null })
		void run.resumeInterrupted()
		await flushPromises()

		expect(after.scan.mock.calls).toEqual([['/P', '/']])
		expect(run.interrupted.value).toBeNull()
		expect(run.status.value).toBe('done')
		expect(run.list.value.folders.flatMap(({ sidecars }) => sidecars.map(({ fileId }) => fileId))).toEqual([1, 3])
	})

	// spec: XMP-009.22
	it('forgets a record that is no scan, and one a dismiss removes', () => {
		const broken = seams([], { [ORPHANED_SCAN_KEY]: '{"path":"/P","cursor":3}' })
		expect(useOrphanedSidecars(broken).interrupted.value).toBeNull()

		const kept = seams([], { [ORPHANED_SCAN_KEY]: JSON.stringify({ path: '/P', cursor: '/', sidecars: [sidecar(1)] }) })
		const run = useOrphanedSidecars(kept)
		run.dismiss()

		expect(run.interrupted.value).toBeNull()
		expect(run.job.row()).toBeNull()
		expect(kept.stored[ORPHANED_SCAN_KEY]).toBeUndefined()
	})
})

describe('useOrphanedSidecars: the trash as a server job', () => {
	// spec: XMP-009.20
	it('is running with 0 of N from the call, before the first await', async () => {
		const fake = seams()
		fake.startJob.mockImplementation(() => new Promise(() => {}))
		const run = await found(fake, 370)

		void run.move()

		expect(run.status.value).toBe('running')
		expect(run.phase.value).toBe('trash')
		expect(run.locked.value).toBe(true)
		expect(run.trashProgress.value).toMatchObject({ total: 370, answered: 0, trashed: 0, skipped: 0 })
		expect(run.job.row()).toMatchObject({ title: 'Moving to trash', status: 'running', done: 0, total: 370 })
	})

	// spec: XMP-009.25
	it('starts the job with the scanned folder and the whole confirmed list', async () => {
		const fake = seams()
		const run = await found(fake, 3)

		await run.move()

		expect(fake.startJob.mock.calls).toEqual([['/P', [sidecar(1), sidecar(2), sidecar(3)]]])
	})

	// spec: XMP-009.20, XMP-009.26
	it('counts what each run request answered, moved and skipped apart', async () => {
		const fake = seams([2])
		const held = gate<OrphanedTrashJob | null>()
		const run = await found(fake, 100)
		fake.runJob.mockImplementationOnce(async () => {
			fake.server.list.slice(0, 25).forEach(({ fileId }) => fake.server.answers.set(fileId, fileId === 2 ? 'notOrphaned' : 'trashed'))
			return { path: '/P', state: 'running', total: 100, answered: 25, trashed: 24, freed: 240 }
		})
		fake.runJob.mockImplementationOnce(() => held.promise)

		void run.move()
		await flushPromises()

		expect(run.trashProgress.value).toEqual({ total: 100, answered: 25, trashed: 24, skipped: 1 })
		expect(run.job.row()).toMatchObject({ done: 25, total: 100 })
		held.settle(null)
	})

	// spec: XMP-009.12, XMP-009.26
	it('runs the job slice by slice to its end and shows the report with the skipped and their reasons', async () => {
		const fake = seams([2])
		const run = await found(fake, 60)

		await run.move()

		expect(fake.runJob).toHaveBeenCalledTimes(3)
		expect(run.status.value).toBe('partial')
		expect(run.report.value).toEqual({ trashed: 59, skipped: [{ path: '/P/s2.xmp', reason: 'notOrphaned' }], notSent: 0 })
		expect(run.freed.value).toBe(590)
		expect(run.list.value.count).toBe(0)
		expect(fake.wait).not.toHaveBeenCalled()
	})

	// spec: XMP-009.12
	it('ends done when every sidecar moved', async () => {
		const run = await found(seams(), 3)

		await run.move()

		expect(run.status.value).toBe('done')
		expect(run.report.value).toEqual({ trashed: 3, skipped: [], notSent: 0 })
		expect(run.retriable.value).toEqual([])
	})

	// spec: XMP-009.27
	it('waits before asking again while another worker moves and the count stands still', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.runJob.mockImplementationOnce(async () => ({ path: '/P', state: 'running', total: 3, answered: 0, trashed: 0, freed: 0 }))

		await run.move()

		expect(fake.wait.mock.calls).toEqual([[JOB_POLL_SECONDS]])
		expect(run.status.value).toBe('done')
	})

	// spec: XMP-009.21, XMP-009.28
	it('stops the server job and ends stopped with what moved and what is left', async () => {
		const fake = seams()
		const held = gate<OrphanedTrashJob | null>()
		const run = await found(fake, 60)
		fake.runJob.mockImplementationOnce(() => held.promise)

		const moving = run.move()
		await flushPromises()
		run.stop()
		expect(run.status.value).toBe('stopping')
		held.settle({ path: '/P', state: 'stopping', total: 60, answered: 0, trashed: 0, freed: 0 })
		await moving

		expect(fake.stopJob).toHaveBeenCalledTimes(1)
		expect(run.status.value).toBe('stopped')
		expect(run.report.value).toEqual({ trashed: 0, skipped: [], notSent: 60 })
	})

	// spec: XMP-009.26
	it('asks once more after a failed run request and goes on', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.runJob.mockRejectedValueOnce(new Error('offline'))

		await run.move()

		expect(fake.wait.mock.calls).toEqual([[JOB_POLL_SECONDS]])
		expect(run.status.value).toBe('done')
		expect(run.noAnswer.value).toBe(false)
	})

	// spec: XMP-009.26
	it('leaves the job to the server after two failed run requests in a row, and says it lost the answer', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.runJob.mockRejectedValue(new Error('offline'))

		await run.move()

		expect(fake.runJob).toHaveBeenCalledTimes(2)
		expect(run.status.value).toBe('failed')
		expect(run.noAnswer.value).toBe(true)
		expect(run.locked.value).toBe(false)
	})

	// spec: XMP-009.25
	it('ends failed with nothing moved when the server refuses the start', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.startJob.mockRejectedValueOnce(new Error('409'))

		await run.move()

		expect(fake.runJob).not.toHaveBeenCalled()
		expect(run.status.value).toBe('failed')
		expect(run.noAnswer.value).toBe(true)
		expect(fake.startJob).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-009.25
	it('sends a start without an answer once more and runs the job to its end', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.startJob.mockRejectedValueOnce(unansweredError())

		await run.move()

		expect(fake.startJob.mock.calls).toEqual([['/P', [sidecar(1), sidecar(2), sidecar(3)]], ['/P', [sidecar(1), sidecar(2), sidecar(3)]]])
		expect(run.status.value).toBe('done')
		expect(run.report.value).toEqual(expect.objectContaining({ trashed: 3, notSent: 0 }))
	})

	// spec: XMP-009.25
	it('ends failed with nothing moved after a second start without an answer', async () => {
		const fake = seams()
		const run = await found(fake, 3)
		fake.startJob.mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())

		await run.move()

		expect(fake.startJob).toHaveBeenCalledTimes(2)
		expect(fake.runJob).not.toHaveBeenCalled()
		expect([run.status.value, run.report.value]).toEqual(['failed', { trashed: 0, skipped: [], notSent: 3 }])
	})

	// spec: XMP-009.25
	it('sends a start of more than 16 KiB in parts that add to the job, and moves every sidecar', async () => {
		const fake = seams()
		const run = await found(fake, 700)

		await run.move()

		const parts = [...fake.startJob.mock.calls, ...fake.addJob.mock.calls]
		expect(fake.startJob).toHaveBeenCalledTimes(1)
		expect(fake.addJob.mock.calls.length).toBeGreaterThan(1)
		expect(parts.every(([path]) => path === '/P')).toBe(true)
		expect(parts.flatMap(([, part]) => part).map(({ fileId }) => fileId)).toEqual(Array.from({ length: 700 }, (_, index) => index + 1))
		expect([run.status.value, run.report.value]).toEqual(['done', { trashed: 700, skipped: [], notSent: 0 }])
	})

	// spec: XMP-009.25
	it('counts the sidecars of a later part without an answer twice, and of the parts after it, as not sent and retries them', async () => {
		const fake = seams()
		const run = await found(fake, 700)
		fake.addJob.mockRejectedValueOnce(unansweredError()).mockRejectedValueOnce(unansweredError())

		await run.move()

		const sent = fake.startJob.mock.calls[0]![1].length
		expect(fake.addJob).toHaveBeenCalledTimes(2)
		expect([run.status.value, run.report.value]).toEqual(['partial', { trashed: sent, skipped: [], notSent: 700 - sent }])
		expect(run.retriable.value.map(({ fileId }) => fileId)).toEqual(Array.from({ length: 700 - sent }, (_, index) => sent + index + 1))
	})

	// spec: XMP-009.23
	it('retries exactly the sidecars that did not move and may move now, as a new job of the same folder', async () => {
		const fake = seams()
		const run = await found(fake, 4)
		fake.runJob.mockImplementationOnce(async () => {
			fake.server.list.forEach(({ fileId }) => fake.server.answers.set(fileId, (['trashed', 'locked', 'notOrphaned', 'failed'] as const)[fileId - 1]!))
			return fake.jobStatus()
		})
		await run.move()
		expect(run.status.value).toBe('partial')
		expect(run.retriable.value.map(({ fileId }) => fileId)).toEqual([2, 4])

		await run.retry()

		expect(fake.startJob.mock.calls.at(-1)).toEqual(['/P', [sidecar(2), sidecar(4)]])
		expect(run.status.value).toBe('done')
	})

	// spec: XMP-009.26
	it('takes up a running job after a reload and runs it to its report', async () => {
		const fake = seams([2])
		await fake.startJob('/P', [sidecar(1), sidecar(2), sidecar(3)])
		const run = useOrphanedSidecars(fake)

		await run.attach()

		expect(run.phase.value).toBe('trash')
		expect(run.status.value).toBe('partial')
		expect(run.report.value).toEqual({ trashed: 2, skipped: [{ path: '/P/s2.xmp', reason: 'notOrphaned' }], notSent: 0 })
	})

	// spec: XMP-009.26, XMP-009.29
	it('shows the report of a job that ended while no page was open, and dismiss forgets it on the server', async () => {
		const fake = seams()
		await fake.startJob('/P', [sidecar(1)])
		await fake.runJob()
		const run = useOrphanedSidecars(fake)

		await run.attach()
		expect([run.status.value, run.job.row()?.status]).toEqual(['done', 'done'])
		run.dismiss()
		await flushPromises()

		expect(fake.dismissJob).toHaveBeenCalledTimes(1)
		expect(run.status.value).toBe('idle')
		expect(run.job.row()).toBeNull()
	})

	// spec: XMP-009.26
	it('takes up nothing without a job, after a failed status request, or while a scan runs', async () => {
		const none = seams()
		none.server.gone = true
		const failing = seams()
		failing.jobStatus.mockRejectedValueOnce(new Error('offline'))
		const scanning = seams()
		scanning.scan.mockImplementation(() => new Promise(() => {}))
		await scanning.startJob('/P', [sidecar(1)])
		const runs = [useOrphanedSidecars(none), useOrphanedSidecars(failing), useOrphanedSidecars(scanning)]
		void runs[2]!.scan('/P')

		await Promise.all(runs.map((run) => run.attach()))

		expect(runs.map((run) => run.status.value)).toEqual(['idle', 'idle', 'running'])
		expect(scanning.runJob).not.toHaveBeenCalled()
	})

	// spec: XMP-009.21
	it('does not retry or move while a run goes', async () => {
		const fake = seams()
		fake.runJob.mockImplementation(() => new Promise(() => {}))
		const run = await found(fake, 3)

		void run.move()
		await flushPromises()
		await run.move()
		await run.retry()

		expect(fake.startJob).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-009.22
	it('dismisses an ended run back to idle, and keeps a running one', async () => {
		const fake = seams()
		fake.runJob.mockImplementation(() => new Promise(() => {}))
		const run = await found(fake, 3)
		void run.move()
		await flushPromises()

		run.dismiss()

		expect(run.status.value).toBe('running')
		expect(fake.dismissJob).not.toHaveBeenCalled()
	})
})
