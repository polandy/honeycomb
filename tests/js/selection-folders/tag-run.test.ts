// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TagRun, TagStatus } from '../../../src/selection-folders/tag-run-api.ts'
import type { TagRunApi } from '../../../src/selection-folders/tag-run.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { removablePhotos } from '../../../src/selection-folders/tag-log.ts'
import { useTagRun } from '../../../src/selection-folders/tag-run.ts'
import { tagStatus } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'
const CHUNK = 10
const targets = (count: number) => Array.from({ length: count }, (_, at) => ({ folderId: 100, fileId: at + 1, path: `/p/${at + 1}.jpg`, tags: [TAG] }))
const logOf = (...fileIds: number[]): TagRun => ({ runId: 'run1', folders: [100], startedAt: 1, entries: fileIds.map((fileId) => ({ folderId: 100, fileId, tags: [TAG], action: 'tagged', recordedAt: 1, removedAt: null })) })
const failure = new Error('offline')
const fail = () => Promise.reject(failure)

/** A server that keeps the run and writes ten photos a chunk; `next` holds or fails the next requests, `outcome` is how a finished run ends. */
function fakeServer(first: TagStatus | null = null, outcome: Partial<TagStatus> = {}) {
	const calls: string[] = []
	const next: Record<'start' | 'run' | 'current' | 'ask' | 'latest', (() => Promise<unknown>)[]> = { start: [], run: [], current: [], ask: [], latest: [] }
	const waits: (() => void)[] = []
	const server = { run: first, log: null as TagRun | null }
	const begin = (name: string, run: Partial<TagStatus>) => async () => {
		calls.push(name)
		await next.start.shift()?.()
		server.run = tagStatus({ state: 'running', done: 0, ...run })
		return server.run
	}
	const ask = (name: string, state: TagStatus['state']) => async (runId: string) => {
		calls.push(`${name} ${runId}`)
		await next.ask.shift()?.()
		server.run = { ...server.run!, state }
		return server.run
	}
	const api: TagRunApi = {
		start: (folderIds, list) => begin(`start ${folderIds.join(',')}: ${list.length}`, { total: list.length })(),
		remove: (folderIds) => begin(`remove ${folderIds.join(',')}`, { mode: 'remove' })(),
		retry: (runId) => begin(`retry ${runId}`, { total: server.run!.total, done: server.run!.done })(),
		run: async (runId) => {
			calls.push(`run ${runId}`)
			await next.run.shift()?.()
			const now = server.run!
			if (now.state === 'running') {
				const done = Math.min(now.done + CHUNK, now.total)
				server.run = done === now.total ? { ...now, state: 'done', done, ...outcome } : { ...now, done }
			}
			return server.run!
		},
		pause: ask('pause', 'paused'),
		resume: ask('resume', 'running'),
		stop: ask('stop', 'stopped'),
		current: async () => {
			await next.current.shift()?.()
			return server.run
		},
		dismiss: async () => {
			calls.push('dismiss')
		},
		latest: async () => {
			await next.latest.shift()?.()
			return server.log
		},
		wait: () => new Promise<void>((resolve) => {
			waits.push(resolve)
		}),
	}
	const told: string[] = []
	const errors: unknown[] = []
	const know = { why: false }
	const tagging = useTagRun(api, {
		error: (error) => errors.push(error),
		ended: () => told.push(`ended ${tagging.status.value}`),
		found: () => told.push('found'),
		refused: () => know.why,
		notRetried: () => told.push('not retried'),
		unsent: (what) => told.push(`unsent ${what}`),
	})
	return { api, calls, next, waits, server, tagging, told, errors, know }
}

/** A promise settled by hand, so a test holds a request in flight. */
function gate() {
	let open!: () => void
	const promise = new Promise<void>((resolve) => {
		open = resolve
	})
	return { hold: () => promise, open }
}

describe('a tag run this page started', () => {
	// spec: SELFOLDERS-004.5, SELFOLDERS-004.14, SELFOLDERS-004.17
	it('shows "0 of N" from the first frame, counts each chunk and ends done with the log read', async () => {
		const { tagging, calls, next, server, told } = fakeServer()
		const [start, second] = [gate(), gate()]
		next.start.push(start.hold)
		next.run.push(async () => undefined, second.hold)

		const running = tagging.start(targets(25), [100])
		expect([tagging.status.value, tagging.mode.value, tagging.place.value]).toEqual(['running', 'tag', { mode: 'tag', done: 0, total: 25 }])
		start.open()
		await flushPromises()
		expect(tagging.place.value).toEqual({ done: 10, total: 25 })
		expect(tagging.report.value).toBeNull()
		server.log = logOf(1)
		second.open()
		await running

		expect(calls).toEqual(['start 100: 25', 'run run1', 'run run1', 'run run1'])
		expect(tagging.status.value).toBe('done')
		expect(tagging.report.value).toEqual({ done: 25, failed: [] })
		expect(tagging.written(100)).toBe(true)
		expect(told).toEqual(['ended done'])
	})

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
	it('ends partial with each failed photo, counts it as handled and tries it again in the same run', async () => {
		const failed = [{ fileId: 1, path: '/p/1.jpg', reason: 'changed' }, { fileId: 2, path: '/p/2.jpg', reason: 'missing' }] as const
		const { tagging, calls, next, told } = fakeServer(null, { done: 3, failedCount: 2, failed })
		await tagging.start(targets(5), [100])

		expect(tagging.status.value).toBe('partial')
		expect(tagging.place.value).toEqual({ done: 5, total: 5 })
		expect(tagging.report.value).toEqual({ done: 3, failed })
		expect(tagging.failedIds.value).toEqual([1, 2])
		expect(tagging.retryable.value).toBe(true)

		const again = gate()
		next.start.push(again.hold)
		const running = tagging.retryFailed()
		expect(tagging.place.value).toMatchObject({ done: 4, total: 5 })
		expect(tagging.failedIds.value).toEqual([1, 2])
		again.open()
		await running

		expect(calls).toContain('retry run1')
		expect(told).toEqual(['ended partial', 'ended partial'])
	})

	// spec: SELFOLDERS-004.9
	it('offers no retry when every failed photo is gone', async () => {
		const { tagging, calls } = fakeServer(null, { done: 0, failedCount: 1, failed: [{ fileId: 1, path: '/p/1.jpg', reason: 'missing' }] })
		await tagging.start(targets(1), [100])
		await tagging.retryFailed()

		expect(tagging.retryable.value).toBe(false)
		expect(calls).not.toContain('retry run1')
	})

	// spec: SELFOLDERS-004.9
	it('keeps the end of the run when a retry does not reach the server', async () => {
		const { tagging, next, told, errors } = fakeServer(null, { done: 0, failedCount: 1, failed: [{ fileId: 1, path: '/p/1.jpg', reason: 'changed' }] })
		await tagging.start(targets(1), [100])
		next.start.push(fail)
		await tagging.retryFailed()

		expect(tagging.status.value).toBe('partial')
		expect(tagging.report.value?.failed).toHaveLength(1)
		expect(told).toEqual(['ended partial', 'not retried'])
		expect(errors).toEqual([failure])
	})

	// spec: SELFOLDERS-004.5
	it('ends failed when the run could not start, and Dismiss clears it', async () => {
		const { tagging, next, told } = fakeServer()
		next.start.push(fail)
		await tagging.start(targets(2), [100])

		expect([tagging.status.value, tagging.report.value, tagging.broken.value]).toEqual(['failed', null, null])
		expect(told).toEqual(['ended failed'])
		expect(tagging.job.row()).toMatchObject({ status: 'failed', done: 0, total: 2, resumable: false })
		tagging.dismiss()
		expect(tagging.job.row()).toBeNull()
	})

	// spec: SELFOLDERS-004.18
	it('shows what it showed before when the user was told why the start was refused', async () => {
		const { tagging, next, know, told } = fakeServer()
		await tagging.start(targets(3), [100])
		know.why = true
		next.start.push(fail)
		await tagging.remove([100], 3)

		expect([tagging.status.value, tagging.mode.value, tagging.report.value]).toEqual(['done', 'tag', { done: 3, failed: [] }])
		expect(told).toEqual(['ended done'])
	})

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.17
	it('stops, pauses and resumes the run on the server', async () => {
		const { tagging, calls, next, waits } = fakeServer()
		const held = gate()
		next.run.push(held.hold)
		const running = tagging.start(targets(25), [100])
		await flushPromises()
		tagging.pause()
		held.open()
		await flushPromises()
		expect(tagging.status.value).toBe('paused')
		expect(tagging.job.row()).toMatchObject({ status: 'paused', pausable: true })

		await tagging.resume()
		waits.at(-1)!()
		const last = gate()
		next.run.push(last.hold)
		await flushPromises()
		tagging.stop()
		last.open()
		await running

		expect(calls.filter((call) => !call.startsWith('run '))).toEqual(['start 100: 25', 'pause run1', 'resume run1', 'stop run1'])
		expect(tagging.status.value).toBe('stopped')
		expect(tagging.report.value?.done).toBeLessThan(25)
	})

	// spec: SELFOLDERS-004.7
	it('removes the tags of the folders as a run of its own kind, and keeps the photos step 1 failed on', async () => {
		const failed = [{ fileId: 9, path: '/p/9.jpg', reason: 'changed' }] as const
		const { tagging, calls, next } = fakeServer(null, { failedCount: 1, failed })
		await tagging.start(targets(1), [100])
		const held = gate()
		next.start.push(held.hold)
		const running = tagging.remove([100, 200], 2)

		expect([tagging.mode.value, tagging.place.value]).toEqual(['remove', { mode: 'remove', done: 0, total: 2 }])
		held.open()
		await running

		expect(calls).toContain('remove 100,200')
		expect(tagging.mode.value).toBe('remove')
		expect(tagging.retryable.value).toBe(false)
		expect(tagging.failedIds.value).toEqual([9])
		expect(tagging.job.row()?.title).toBe('Removing tags')
	})

	// spec: SELFOLDERS-005.15
	it('names the photos an ended run logged but did not write', async () => {
		const { tagging } = fakeServer(null, { state: 'stopped', done: 0, unreached: [{ folderId: 100, fileId: 7 }] })
		await tagging.start(targets(8), [100])

		expect([...tagging.unreached.value]).toEqual(['100:7'])
	})
})

describe('a tag run the page finds', () => {
	// spec: SELFOLDERS-004.17
	it('is taken over and moved on to its end when the app opens', async () => {
		const { tagging, calls, told } = fakeServer(tagStatus({ state: 'running', done: 10, total: 25 }))
		await tagging.attach()

		expect(calls).toEqual(['run run1', 'run run1'])
		expect(tagging.report.value?.done).toBe(25)
		expect(told).toEqual(['ended done'])
	})

	// spec: SELFOLDERS-004.17
	it('shows one that ended with the page closed, with its log, and leaves once another device dismissed it', async () => {
		const { tagging, server, told } = fakeServer(tagStatus())
		server.log = logOf(1, 2)
		await tagging.attach()
		expect([tagging.status.value, tagging.written(100)]).toEqual(['done', true])
		await tagging.attach()
		expect(told).toEqual(['found'])

		server.run = null
		server.log = null
		await tagging.attach()
		expect([tagging.status.value, tagging.job.row(), tagging.written(100)]).toEqual(['idle', null, false])
	})

	// spec: SELFOLDERS-004.17
	it('offers Resume for a run that broke, which goes on from its place', async () => {
		const { tagging, calls } = fakeServer(tagStatus({ state: 'failed', done: 10, total: 15 }))
		await tagging.attach()
		expect([tagging.status.value, tagging.broken.value, tagging.report.value, tagging.job.row()?.resumable]).toEqual(['failed', 'failed', null, true])

		await tagging.resume()
		expect(calls).toEqual(['resume run1', 'run run1'])
		expect(tagging.report.value?.done).toBe(15)
	})

	// spec: SELFOLDERS-004.17
	it('is lost after the third request without an answer, and says when an ask does not get through', async () => {
		const { tagging, next, waits, told } = fakeServer(tagStatus({ state: 'running', done: 0 }))
		next.run.push(fail)
		next.current.push(async () => undefined, fail, fail)
		const attached = tagging.attach()
		for (let turn = 0; turn < 3; turn++) {
			await flushPromises()
			waits.at(-1)?.()
		}
		await attached
		expect([tagging.status.value, tagging.broken.value]).toEqual(['failed', 'lost'])
		expect(told).toEqual(['ended failed'])

		next.ask.push(fail)
		await tagging.resume()
		expect(told).toEqual(['ended failed', 'unsent resume'])
	})
})

describe('the run log', () => {
	// spec: SELFOLDERS-004.8
	it('fixes the tag of a folder while an entry is not removed, keeps the log on an error and takes no older answer', async () => {
		const { tagging, server, next, errors } = fakeServer()
		expect(tagging.written(100)).toBe(false)
		server.log = logOf(1)
		await tagging.readLog()
		expect([tagging.written(100), tagging.written(200)]).toEqual([true, false])

		next.latest.push(fail)
		await tagging.readLog()
		expect([tagging.written(100), errors]).toEqual([true, [failure]])

		const late = gate()
		const old = logOf(2)
		next.latest.push(async () => {
			await late.hold()
			server.log = old
		})
		const older = tagging.readLog()
		server.log = null
		await tagging.readLog()
		late.open()
		await older
		expect(tagging.run.value).toBeNull()
	})

	// spec: SELFOLDERS-004.7
	it('counts each photo with an open tag of a ticked folder once', () => {
		const log = logOf(1, 1, 2)
		const entries = [...log.entries, { ...log.entries[0]!, fileId: 3, removedAt: 5 }, { ...log.entries[0]!, fileId: 4, action: 'skipped' }, { ...log.entries[0]!, fileId: 5, folderId: 200 }]

		expect(removablePhotos({ ...log, entries }, new Set([100]))).toBe(2)
		expect(removablePhotos(null, new Set([100]))).toBe(0)
	})
})
