// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecar, OrphanedSidecarAnswer } from '../../src/logic/orphaned-sidecars.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { RateLimitedError } from '../../src/logic/retry-after.ts'
import { useOrphanedSidecars } from '../../src/trash/orphaned-sidecars-run.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))

const sidecar = (fileId: number, folder = '/P'): OrphanedSidecar => ({ fileId, etag: `etag-${fileId}`, path: `${folder}/s${fileId}.xmp`, size: 10 })

/** What Nextcloud's move into the trash bin took per sidecar on the dev instance (2026-12-07), and a common proxy limit. */
const MS_PER_SIDECAR = 75
const SERVER_LIMIT_MS = 30_000

/** Seams with two pages of orphans under `/P`, the second in `/P/2024`, a trash that trashes all but `notOrphaned`, a clock the trash moves on and an instant wait. */
function seams(notOrphaned: readonly number[] = []) {
	const clock = { ms: 0 }
	return {
		clock,
		now: () => clock.ms,
		wait: vi.fn(async (_seconds: number) => {}),
		scan: vi.fn(async (_path: string, cursor: string) => (cursor === ''
			? { sidecars: [sidecar(1), sidecar(2)], nextCursor: '/' }
			: { sidecars: [sidecar(3, '/P/2024')], nextCursor: null })),
		trash: vi.fn(async (sidecars: readonly { fileId: number, etag: string }[]): Promise<OrphanedSidecarAnswer[]> => sidecars.map(({ fileId }) => ({ fileId, result: notOrphaned.includes(fileId) ? 'notOrphaned' : 'trashed' }))),
	}
}

describe('useOrphanedSidecars', () => {
	// spec: XMP-009.11
	it('scans page after page and lists every orphan by folder', async () => {
		const fake = seams()
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()

		expect(fake.scan.mock.calls).toEqual([['/P', ''], ['/P', '/']])
		expect(run.status.value).toBe('found')
		expect(run.list.value.folders.map(({ path, count }) => [path, count])).toEqual([['/P', 2], ['/P/2024', 1]])
		expect(run.list.value).toMatchObject({ count: 3, size: 30 })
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
		await flushPromises()
		await run.move()

		expect(fake.trash).not.toHaveBeenCalled()
		expect(run.status.value).toBe('idle')
		expect(run.list.value.count).toBe(0)
	})

	// spec: XMP-009.10
	it('drops the pages of a scan that a new scan replaced', async () => {
		const fake = seams()
		let second!: (page: { sidecars: OrphanedSidecar[], nextCursor: null }) => void
		fake.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1)], nextCursor: '/' }))
		fake.scan.mockImplementationOnce(() => new Promise((settle) => {
			second = settle
		}))
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()
		void run.scan('/Q')
		second({ sidecars: [sidecar(9)], nextCursor: null })
		await flushPromises()

		expect(run.list.value.folders.flatMap(({ sidecars }) => sidecars.map(({ fileId }) => fileId))).toEqual([1, 2, 3])
	})

	// spec: XMP-009.12
	it('moves the confirmed list and reports the trashed and the skipped', async () => {
		const fake = seams([2])
		const run = await found(fake, 3)

		await run.move()

		expect(fake.trash.mock.calls[0]![0]).toEqual([{ fileId: 1, etag: 'etag-1' }, { fileId: 2, etag: 'etag-2' }, { fileId: 3, etag: 'etag-3' }])
		expect(run.status.value).toBe('done')
		expect(run.problem.value).toBeNull()
		expect(run.report.value).toEqual({ trashed: 2, skipped: [{ path: '/P/s2.xmp', reason: 'notOrphaned' }], notSent: 0 })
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
		expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(2000)
		expect(run.problem.value).toBeNull()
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

		expect(fake.trash.mock.calls.map(([batch]) => batch[0]!.fileId)).toEqual([1, 1, 26, 51])
		expect(fake.trash.mock.calls.map(([batch]) => batch.length)).toEqual([25, 25, 25, 10])
		expect(run.problem.value).toBeNull()
		expect(run.report.value).toEqual({ trashed: 60, skipped: [], notSent: 0 })
	})

	// spec: XMP-009.12, XMP-009.16
	it('stops when the first request fails twice and counts every sidecar as not sent, none as skipped', async () => {
		const fake = seams()
		fake.trash.mockRejectedValue(new Error('offline'))
		const run = await found(fake, 1834)

		await run.move()

		expect(fake.trash).toHaveBeenCalledTimes(2)
		expect(run.status.value).toBe('done')
		expect(run.problem.value).toBe('trash')
		expect(run.report.value).toEqual({ trashed: 0, skipped: [], notSent: 1834 })
	})

	// spec: XMP-009.12, XMP-009.16
	it('stops when a middle request fails twice and counts its sidecars and the later ones as not sent', async () => {
		const fake = seams([3])
		fake.trash.mockImplementationOnce(async (batch) => batch.map(({ fileId }) => ({ fileId, result: fileId === 3 ? 'notOrphaned' : 'trashed' })))
		fake.trash.mockRejectedValueOnce(new Error('offline'))
		fake.trash.mockRejectedValueOnce(new Error('offline'))
		const run = await found(fake, 100)

		await run.move()

		expect(fake.trash).toHaveBeenCalledTimes(3)
		expect(run.problem.value).toBe('trash')
		expect(run.report.value).toEqual({ trashed: 24, skipped: [{ path: '/P/s3.xmp', reason: 'notOrphaned' }], notSent: 75 })
	})

	// spec: XMP-009.16
	it('waits out a 429 as often as it comes, at most 60 s, without using up the retry', async () => {
		const fake = seams()
		fake.trash.mockRejectedValueOnce(new RateLimitedError(7))
		fake.trash.mockRejectedValueOnce(new RateLimitedError(600))
		fake.trash.mockRejectedValueOnce(new Error('offline'))
		const run = await found(fake, 10)

		await run.move()

		expect(fake.wait.mock.calls).toEqual([[7], [60]])
		expect(fake.trash).toHaveBeenCalledTimes(4)
		expect(run.problem.value).toBeNull()
		expect(run.report.value).toEqual({ trashed: 10, skipped: [], notSent: 0 })
	})

	// spec: XMP-009.11
	it('reports a failed scan and keeps nothing', async () => {
		const fake = seams()
		fake.scan.mockRejectedValueOnce(new Error('offline'))
		const run = useOrphanedSidecars(fake)

		void run.scan('/P')
		await flushPromises()
		await run.move()

		expect(run.status.value).toBe('idle')
		expect(run.problem.value).toBe('scan')
		expect(fake.trash).not.toHaveBeenCalled()
	})
})

/** A run that found `count` orphans in `/P`. */
async function found(fake: ReturnType<typeof seams>, count: number) {
	fake.scan.mockImplementation(async () => ({ sidecars: Array.from({ length: count }, (_, index) => sidecar(index + 1)), nextCursor: null }))
	const run = useOrphanedSidecars(fake)
	void run.scan('/P')
	await flushPromises()
	return run
}
