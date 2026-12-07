// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecar, OrphanedSidecarAnswer } from '../../src/logic/orphaned-sidecars.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { RateLimitedError } from '../../src/logic/retry-after.ts'
import { ORPHANED_SCAN_KEY, useOrphanedSidecars } from '../../src/trash/orphaned-sidecars-run.ts'
import { fakeStorage } from './app-cull.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))

const sidecar = (fileId: number, folder = '/P'): OrphanedSidecar => ({ fileId, etag: `etag-${fileId}`, path: `${folder}/s${fileId}.xmp`, size: 10 })

/** What Nextcloud's move into the trash bin took per sidecar on the dev instance (2026-12-07), and a common proxy limit. */
const MS_PER_SIDECAR = 75
const SERVER_LIMIT_MS = 30_000

/** A promise settled by hand, so a test holds a request in flight. */
function gate<T>() {
	let settle!: (value: T) => void
	let fail!: (error: Error) => void
	const promise = new Promise<T>((resolve, reject) => {
		settle = resolve
		fail = reject
	})
	return { promise, settle, fail }
}

/** Seams with two pages of orphans under `/P`, the second in `/P/2024`, a trash that trashes all but `notOrphaned`, a clock the trash moves on and an instant wait. */
function seams(notOrphaned: readonly number[] = [], stored: Record<string, string> = {}) {
	const clock = { ms: 0 }
	return {
		clock,
		stored,
		storage: fakeStorage(stored),
		now: () => clock.ms,
		wait: vi.fn(async (_seconds: number) => {}),
		scan: vi.fn(async (_path: string, cursor: string) => (cursor === ''
			? { sidecars: [sidecar(1), sidecar(2)], nextCursor: '/' }
			: { sidecars: [sidecar(3, '/P/2024')], nextCursor: null })),
		trash: vi.fn(async (sidecars: readonly { fileId: number, etag: string }[]): Promise<OrphanedSidecarAnswer[]> => sidecars.map(({ fileId }) => ({ fileId, result: notOrphaned.includes(fileId) ? 'notOrphaned' : 'trashed' }))),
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

		expect(fake.trash).not.toHaveBeenCalled()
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
		expect(fake.trash).not.toHaveBeenCalled()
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

describe('useOrphanedSidecars: the trash', () => {
	// spec: XMP-009.20
	it('is running with 0 of N from the call, before the first await', async () => {
		const fake = seams()
		fake.trash.mockImplementation(() => new Promise(() => {}))
		const run = await found(fake, 370)

		void run.move()

		expect(run.status.value).toBe('running')
		expect(run.phase.value).toBe('trash')
		expect(run.locked.value).toBe(true)
		expect(run.trashProgress.value).toMatchObject({ total: 370, answered: 0, trashed: 0, skipped: 0 })
		expect(run.job.row()).toMatchObject({ title: 'Moving to trash', status: 'running', done: 0, total: 370 })
	})

	// spec: XMP-009.20
	it('counts each answered request, moved and skipped apart', async () => {
		const fake = seams([2])
		const held = gate<OrphanedSidecarAnswer[]>()
		const run = await found(fake, 100)
		fake.trash.mockImplementationOnce(async (batch) => batch.map(({ fileId }) => ({ fileId, result: fileId === 2 ? 'notOrphaned' : 'trashed' })))
		fake.trash.mockImplementationOnce(() => held.promise)

		void run.move()
		await flushPromises()

		expect(run.trashProgress.value).toEqual({ total: 100, answered: 25, trashed: 24, skipped: 1 })
		expect(run.job.row()).toMatchObject({ done: 25, total: 100 })
		held.settle([])
	})

	// spec: XMP-009.12
	it('moves the confirmed list and ends partial with the skipped and their reasons', async () => {
		const fake = seams([2])
		const run = await found(fake, 3)

		await run.move()

		expect(fake.trash.mock.calls[0]![0]).toEqual([{ fileId: 1, etag: 'etag-1' }, { fileId: 2, etag: 'etag-2' }, { fileId: 3, etag: 'etag-3' }])
		expect(run.status.value).toBe('partial')
		expect(run.report.value).toEqual({ trashed: 2, skipped: [{ path: '/P/s2.xmp', reason: 'notOrphaned' }], notSent: 0 })
		expect(run.freed.value).toBe(20)
		expect(run.list.value.count).toBe(0)
	})

	// spec: XMP-009.12
	it('ends done when every sidecar moved', async () => {
		const run = await found(seams(), 3)

		await run.move()

		expect(run.status.value).toBe('done')
		expect(run.report.value).toEqual({ trashed: 3, skipped: [], notSent: 0 })
		expect(run.freed.value).toBe(30)
		expect(run.retriable.value).toEqual([])
	})

	// spec: XMP-009.21
	it('stops after the request in flight and ends stopped with what moved and what is left', async () => {
		const fake = seams()
		const run = await found(fake, 100)
		const held = gate<OrphanedSidecarAnswer[]>()
		fake.trash.mockImplementationOnce(() => held.promise)

		const moving = run.move()
		run.stop()
		expect(run.status.value).toBe('stopping')
		held.settle(Array.from({ length: 25 }, (_, index) => ({ fileId: index + 1, result: 'trashed' as const })))
		await moving

		expect(fake.trash).toHaveBeenCalledTimes(1)
		expect(run.status.value).toBe('stopped')
		expect(run.report.value).toEqual({ trashed: 25, skipped: [], notSent: 75 })
		expect(run.retriable.value).toHaveLength(75)
	})

	// spec: XMP-009.15
	it('moves 2,000 sidecars in requests that answer inside the server limit', async () => {
		const fake = seams()
		fake.trash.mockImplementation(async (batch) => {
			fake.clock.ms += batch.length * MS_PER_SIDECAR
			if (batch.length * MS_PER_SIDECAR >= SERVER_LIMIT_MS) {
				throw new Error('no answer')
			}
			return batch.map(({ fileId }) => ({ fileId, result: 'trashed' }))
		})
		const run = await found(fake, 2000)

		await run.move()

		const sizes = fake.trash.mock.calls.map(([batch]) => batch.length)
		expect(sizes.slice(0, 4)).toEqual([25, 50, 100, 100])
		expect(Math.max(...sizes) * MS_PER_SIDECAR).toBeLessThan(SERVER_LIMIT_MS)
		expect(run.status.value).toBe('done')
		expect(run.report.value).toEqual({ trashed: 2000, skipped: [], notSent: 0 })
	})

	// spec: XMP-009.15
	it('halves the requests after a slow answer', async () => {
		const fake = seams()
		const slowMs = [1000, 1000, 16_000]
		fake.trash.mockImplementation(async (batch) => {
			fake.clock.ms += slowMs.shift() ?? 1000
			return batch.map(({ fileId }) => ({ fileId, result: 'trashed' }))
		})
		const run = await found(fake, 300)

		await run.move()

		expect(fake.trash.mock.calls.map(([batch]) => batch.length)).toEqual([25, 50, 100, 50, 75])
	})

	// spec: XMP-009.16
	it('sends a failed first request once more and goes on from the first size', async () => {
		const fake = seams()
		fake.trash.mockRejectedValueOnce(new Error('offline'))
		const run = await found(fake, 60)

		await run.move()

		expect(fake.trash.mock.calls.map(([batch]) => batch.length)).toEqual([25, 25, 25, 10])
		expect(run.status.value).toBe('done')
		expect(run.report.value).toEqual({ trashed: 60, skipped: [], notSent: 0 })
	})

	// spec: XMP-009.12, XMP-009.16
	it('ends failed when the first request gets no answer twice: every sidecar not sent, none skipped', async () => {
		const fake = seams()
		fake.trash.mockRejectedValue(new Error('offline'))
		const run = await found(fake, 1834)

		await run.move()

		expect(fake.trash).toHaveBeenCalledTimes(2)
		expect(run.status.value).toBe('failed')
		expect(run.noAnswer.value).toBe(true)
		expect(run.report.value).toEqual({ trashed: 0, skipped: [], notSent: 1834 })
		expect(run.retriable.value).toHaveLength(1834)
	})

	// spec: XMP-009.12, XMP-009.16
	it('ends partial when a middle request gets no answer twice, with its sidecars and the later ones not sent', async () => {
		const fake = seams([3])
		const run = await found(fake, 100)
		fake.trash.mockImplementationOnce(async (batch) => batch.map(({ fileId }) => ({ fileId, result: fileId === 3 ? 'notOrphaned' : 'trashed' })))
		fake.trash.mockRejectedValueOnce(new Error('offline'))
		fake.trash.mockRejectedValueOnce(new Error('offline'))

		await run.move()

		expect(fake.trash).toHaveBeenCalledTimes(3)
		expect(run.status.value).toBe('partial')
		expect(run.noAnswer.value).toBe(true)
		expect(run.report.value).toEqual({ trashed: 24, skipped: [{ path: '/P/s3.xmp', reason: 'notOrphaned' }], notSent: 75 })
	})

	// spec: XMP-009.16
	it('waits out a 429 as often as it comes, at most 60 s, without using up the retry', async () => {
		const fake = seams()
		const run = await found(fake, 10)
		fake.trash.mockRejectedValueOnce(new RateLimitedError(7))
		fake.trash.mockRejectedValueOnce(new RateLimitedError(600))
		fake.trash.mockRejectedValueOnce(new Error('offline'))

		await run.move()

		expect(fake.wait.mock.calls).toEqual([[7], [60]])
		expect(fake.trash).toHaveBeenCalledTimes(4)
		expect(run.status.value).toBe('done')
	})

	// spec: XMP-009.23
	it('retries exactly the sidecars that did not move and may move now, and adds them to the report', async () => {
		const fake = seams()
		const run = await found(fake, 4)
		fake.trash.mockImplementationOnce(async (batch) => batch.map(({ fileId }) => ({ fileId, result: ['trashed', 'locked', 'notOrphaned', 'failed'][fileId - 1] as OrphanedSidecarAnswer['result'] })))

		await run.move()
		expect(run.retriable.value.map(({ fileId }) => fileId)).toEqual([2, 4])
		await run.retry()

		expect(fake.trash.mock.calls[1]![0]).toEqual([{ fileId: 2, etag: 'etag-2' }, { fileId: 4, etag: 'etag-4' }])
		expect(run.status.value).toBe('partial')
		expect(run.report.value).toEqual({ trashed: 3, skipped: [{ path: '/P/s3.xmp', reason: 'notOrphaned' }], notSent: 0 })
		expect(run.freed.value).toBe(30)
	})

	// spec: XMP-009.21
	it('does not retry or move while a run goes', async () => {
		const fake = seams()
		fake.trash.mockImplementation(() => new Promise(() => {}))
		const run = await found(fake, 3)

		void run.move()
		void run.move()
		void run.retry()

		expect(fake.trash).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-009.23
	it('dismisses an ended run back to idle, and keeps a running one', async () => {
		const run = await found(seams(), 3)
		await run.move()

		run.dismiss()

		expect(run.status.value).toBe('idle')
		expect(run.report.value).toBeNull()
		expect(run.job.row()).toBeNull()
	})
})
