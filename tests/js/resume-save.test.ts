// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { logger } from '../../src/shared/logger.ts'
import { first, pending, resumeOn, second, SET, third } from './resume-fixture.ts'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('useResume saving', () => {
	it('does not send the same position again when only the progress object is renewed', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()

		flow.shown.value = first
		await flushPromises()
		flow.progress.value = { decided: 0, total: 3 }
		await flushPromises()

		expect(flow.saved).toHaveLength(1)
	})

	// spec: DECISIONS-002.8
	it('sends no position while the sidecars are read, then the final count', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()

		flow.reading.value = true
		flow.shown.value = first
		await flushPromises()
		expect(flow.saved).toEqual([])

		flow.progress.value = { decided: 101, total: 3 }
		flow.reading.value = false
		await flushPromises()
		expect(flow.saved.map((position) => position.decided)).toEqual([101])
	})

	it('sends one save at a time, then only the latest of those that waited', async () => {
		const saves = [pending(), pending()]
		const queue = [...saves]
		const flow = resumeOn(async () => [], () => queue.shift()!.promise)
		flow.offer()
		await flushPromises()

		flow.shown.value = first
		await nextTick()
		flow.shown.value = second
		await nextTick()
		flow.shown.value = third
		await nextTick()
		expect(flow.saved.map((position) => position.fileId)).toEqual([1])

		saves[0]!.settle(false)
		await flushPromises()
		expect(flow.saved.map((position) => position.fileId)).toEqual([1, 4])
	})

	// spec: STATS-001.39
	it('sends the active time taken when the save goes out, so a queued save carries what came meanwhile', async () => {
		const saves = [pending(), pending()]
		const queue = [...saves]
		const flow = resumeOn(async () => [], () => queue.shift()!.promise)
		flow.offer()
		await flushPromises()

		flow.act(90)
		flow.shown.value = first
		await nextTick()
		flow.act(20)
		flow.shown.value = second
		await nextTick()
		flow.act(5)
		saves[0]!.settle(false)
		await flushPromises()

		expect(flow.seconds).toEqual([90, 25])
	})

	// spec: STATS-001.39
	it('books the active seconds back when the save fails, so the next save carries them', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const saves = [pending(), pending()]
		const queue = [...saves]
		const flow = resumeOn(async () => [], () => queue.shift()!.promise)
		flow.offer()
		await flushPromises()

		flow.act(90)
		flow.shown.value = first
		await nextTick()
		saves[0]!.settle(true)
		await flushPromises()
		flow.act(10)
		flow.shown.value = second
		await flushPromises()

		expect(flow.seconds).toEqual([90, 100])
	})

	// spec: DECISIONS-002.7
	it('sends a position again that a failed save did not store', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const saves = [pending(), pending()]
		const queue = [...saves]
		const flow = resumeOn(async () => [], () => queue.shift()!.promise)
		flow.offer()
		await flushPromises()

		flow.shown.value = first
		await nextTick()
		saves[0]!.settle(true)
		await flushPromises()
		flow.folderSet.value = { ...SET }
		await flushPromises()

		expect(flow.saved.map((position) => position.fileId)).toEqual([1, 1])
	})

	// spec: DECISIONS-002.11
	it('logs a failed read or save and goes on', async () => {
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const flow = resumeOn(async () => {
			throw new Error('offline')
		}, async () => {
			throw new Error('offline')
		})
		flow.offer()
		await flushPromises()
		flow.shown.value = first
		await flushPromises()
		flow.shown.value = second
		await flushPromises()

		expect(flow.offered.value).toBe(false)
		expect(flow.saved.map((position) => position.fileId)).toEqual([1, 3])
		expect(logged.mock.calls.map(([message]) => message)).toEqual(['Could not read the resume positions.', 'Could not save the resume position.', 'Could not save the resume position.'])
	})

	it('saves nothing without an open folder set', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		flow.folderSet.value = null
		flow.shown.value = first
		await flushPromises()

		expect(flow.saved).toEqual([])
	})
})
