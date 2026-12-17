// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecar, OrphanedTrashJob } from '../../../src/logic/orphaned-sidecars.ts'

import { describe, expect, it } from 'vitest'
import { groupByFolder, jobEnded, jobOutcome, withUnsentSidecars } from '../../../src/logic/orphaned-sidecars.ts'

const sidecar = (fileId: number, path: string, size = 100): OrphanedSidecar => ({ fileId, etag: `etag-${fileId}`, path, size })

describe('groupByFolder', () => {
	// spec: XMP-009.11
	it('groups the sidecars by folder in the order found, with each folder\'s and the total count and size', () => {
		const list = groupByFolder([sidecar(1, '/P/a.xmp', 10), sidecar(2, '/P/2024/b.CR2.xmp', 20), sidecar(3, '/P/c.xmp', 30), sidecar(4, '/top.xmp', 5)])

		expect(list).toEqual({
			folders: [
				{ path: '/P', count: 2, size: 40, sidecars: [{ ...sidecar(1, '/P/a.xmp', 10), name: 'a.xmp' }, { ...sidecar(3, '/P/c.xmp', 30), name: 'c.xmp' }] },
				{ path: '/P/2024', count: 1, size: 20, sidecars: [{ ...sidecar(2, '/P/2024/b.CR2.xmp', 20), name: 'b.CR2.xmp' }] },
				{ path: '/', count: 1, size: 5, sidecars: [{ ...sidecar(4, '/top.xmp', 5), name: 'top.xmp' }] },
			],
			count: 4,
			size: 65,
		})
	})

	// spec: XMP-009.11
	it('is empty without sidecars', () => {
		expect(groupByFolder([])).toEqual({ folders: [], count: 0, size: 0 })
	})
})

/** An ended job with `trashed` moved, the skipped and those left. */
function ended(state: OrphanedTrashJob['state'], trashed: number, skipped: OrphanedTrashJob['skipped'] = [], left: OrphanedTrashJob['left'] = []): OrphanedTrashJob {
	return { path: '/P', state, total: trashed + skipped.length + left.length, answered: trashed + skipped.length, trashed, freed: trashed * 100, skipped, left }
}

describe('jobOutcome', () => {
	// spec: XMP-009.12
	it('counts the trashed sidecars and lists each skipped one with its reason', () => {
		const outcome = jobOutcome(ended('done', 1, [{ ...sidecar(2, '/P/b.xmp'), result: 'notOrphaned' }, { ...sidecar(3, '/P/c.xmp'), result: 'changed' }]))

		expect(outcome).toEqual({ end: 'partial', report: { trashed: 1, skipped: [{ path: '/P/b.xmp', reason: 'notOrphaned' }, { path: '/P/c.xmp', reason: 'changed' }], notSent: 0 }, retriable: [] })
	})

	// spec: XMP-009.12
	it('counts a sidecar without an answer as not sent, never as skipped', () => {
		const outcome = jobOutcome(ended('stopped', 1, [], [sidecar(2, '/P/b.xmp'), sidecar(3, '/P/c.xmp')]))

		expect(outcome.end).toBe('stopped')
		expect(outcome.report).toEqual({ trashed: 1, skipped: [], notSent: 2 })
	})

	// spec: XMP-009.23
	it('retries the locked, the failed and those left, never one the server skipped for good', () => {
		const outcome = jobOutcome(ended('done', 0, [{ ...sidecar(1, '/P/a.xmp'), result: 'locked' }, { ...sidecar(2, '/P/b.xmp'), result: 'failed' }, { ...sidecar(3, '/P/c.xmp'), result: 'notFound' }], [sidecar(4, '/P/d.xmp')]))

		expect(outcome.retriable).toEqual([sidecar(1, '/P/a.xmp'), sidecar(2, '/P/b.xmp'), sidecar(4, '/P/d.xmp')])
		expect(outcome.end).toBe('partial')
	})

	// spec: XMP-009.12, XMP-009.30
	it('is done when every sidecar moved, failed when nothing moved nor was skipped, partial after a failure that moved some', () => {
		expect(jobOutcome(ended('done', 3)).end).toBe('done')
		expect(jobOutcome(ended('failed', 0, [], [sidecar(1, '/P/a.xmp')])).end).toBe('failed')
		expect(jobOutcome(ended('failed', 2, [], [sidecar(3, '/P/c.xmp')])).end).toBe('partial')
	})

	// spec: XMP-009.12
	it('reads a job without the end fields as nothing skipped and nothing left', () => {
		expect(jobOutcome({ path: '/P', state: 'done', total: 2, answered: 2, trashed: 2, freed: 20 })).toEqual({ end: 'done', report: { trashed: 2, skipped: [], notSent: 0 }, retriable: [] })
	})
})

describe('jobEnded', () => {
	// spec: XMP-009.26
	it('is false while the job runs or stops, true at every end', () => {
		expect((['running', 'stopping', 'done', 'stopped', 'failed'] as const).map((state) => jobEnded(ended(state, 0)))).toEqual([false, false, true, true, true])
	})
})

describe('withUnsentSidecars', () => {
	const left = { fileId: 9, etag: 'e9', path: '/P/s9.xmp', size: 1 }
	const outcome = (end: 'done' | 'partial' | 'stopped' | 'failed', trashed: number) => ({ end, report: { trashed, skipped: [], notSent: 1 }, retriable: [] })

	// spec: XMP-009.25
	it('counts the sidecars no part brought to the server as not sent and retries them; a done job turns partial, or failed with nothing moved', () => {
		expect(withUnsentSidecars(outcome('done', 3), [left])).toEqual({ end: 'partial', report: { trashed: 3, skipped: [], notSent: 2 }, retriable: [left] })
		expect(withUnsentSidecars(outcome('done', 0), [left]).end).toBe('failed')
		expect(withUnsentSidecars(outcome('stopped', 3), [left]).end).toBe('stopped')
		expect(withUnsentSidecars(outcome('done', 3), [])).toEqual(outcome('done', 3))
	})
})
