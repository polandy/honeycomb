// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobKind, JobRow } from '../../src/shared/jobs.ts'

import { describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useJobs } from '../../src/shared/jobs.ts'

/** A job of `kind` whose row the test sets. */
function fakeJob(kind: JobKind, row: JobRow | null = null) {
	const shown = shallowRef<JobRow | null>(row)
	return { shown, job: { kind, row: () => shown.value, pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), dismiss: vi.fn(() => (shown.value = null)) } }
}

const running = (title: string): JobRow => ({ title, status: 'running', done: 2, total: 10, detail: '' })

describe('useJobs', () => {
	// spec: APP-001.34
	it('lists no row for a job that has not started', () => {
		const jobs = useJobs()
		jobs.register(fakeJob('similarity').job)

		expect(jobs.rows.value).toEqual([])
		expect(jobs.running.value).toBe(0)
	})

	// spec: APP-001.34
	it('lists a started job and counts it as running', () => {
		const jobs = useJobs()
		const { shown, job } = fakeJob('similarity')
		jobs.register(job)

		shown.value = running('Similarity')

		expect(jobs.rows.value).toEqual([{ kind: 'similarity', pausable: true, ...running('Similarity') }])
		expect(jobs.running.value).toBe(1)
	})

	// spec: APP-001.34
	it('runs two jobs of different kinds at once', () => {
		const jobs = useJobs()
		jobs.register(fakeJob('similarity', running('Similarity')).job)
		jobs.register(fakeJob('orphaned-sidecars', { ...running('Orphaned sidecars'), status: 'paused' }).job)

		expect(jobs.rows.value.map((row) => row.kind)).toEqual(['similarity', 'orphaned-sidecars'])
		expect(jobs.running.value).toBe(2)
	})

	// spec: XMP-009.21
	it('lists a row without a total and one that cannot pause as they are', () => {
		const jobs = useJobs()
		jobs.register(fakeJob('orphaned-sidecars', { title: 'Sidecar scan', status: 'running', done: 12, total: null, detail: '/P', pausable: false }).job)

		expect(jobs.rows.value).toEqual([{ kind: 'orphaned-sidecars', title: 'Sidecar scan', status: 'running', done: 12, total: null, detail: '/P', pausable: false }])
	})

	// spec: APP-001.34
	it('holds one job per kind', () => {
		const jobs = useJobs()
		jobs.register(fakeJob('similarity').job)

		expect(() => jobs.register(fakeJob('similarity').job)).toThrow('A job of the kind similarity is already registered')
	})

	// spec: APP-001.34
	it('hands pause, resume and stop to the job of the kind', () => {
		const jobs = useJobs()
		const { job } = fakeJob('similarity', running('Similarity'))
		jobs.register(job)

		jobs.pause('similarity')
		jobs.resume('similarity')
		jobs.stop('similarity')

		expect(job.pause).toHaveBeenCalledTimes(1)
		expect(job.resume).toHaveBeenCalledTimes(1)
		expect(job.stop).toHaveBeenCalledTimes(1)
	})

	// spec: APP-001.34
	it('keeps a finished job until it is dismissed, and dismisses no running one', () => {
		const jobs = useJobs()
		const { shown, job } = fakeJob('similarity', running('Similarity'))
		jobs.register(job)

		jobs.dismiss('similarity')
		expect(job.dismiss).not.toHaveBeenCalled()
		shown.value = { ...running('Similarity'), status: 'done' }
		expect(jobs.running.value).toBe(0)
		expect(jobs.rows.value).toHaveLength(1)

		jobs.dismiss('similarity')

		expect(job.dismiss).toHaveBeenCalledTimes(1)
		expect(jobs.rows.value).toEqual([])
	})

	// spec: APP-001.34
	it('offers Pause only for a job that can pause and opens only a job with its own result', () => {
		const jobs = useJobs()
		const open = vi.fn()
		jobs.register(fakeJob('similarity').job)
		jobs.register({ kind: 'move', row: () => null, stop: vi.fn(), open, dismiss: vi.fn() })

		expect(jobs.canPause('similarity')).toBe(true)
		expect(jobs.canPause('move')).toBe(false)
		expect(jobs.open('similarity')).toBe(false)
		expect(jobs.open('move')).toBe(true)
		expect(open).toHaveBeenCalledTimes(1)
		expect(jobs.open('orphaned-sidecars')).toBe(false)
	})

	// spec: APP-001.34
	it('does nothing for a kind without a job', () => {
		const jobs = useJobs()

		expect(() => {
			jobs.pause('similarity')
			jobs.stop('orphaned-sidecars')
			jobs.dismiss('similarity')
		}).not.toThrow()
	})
})
