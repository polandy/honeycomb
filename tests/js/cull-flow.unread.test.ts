// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../src/logic/decision.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useLeavePrompt } from '../../src/cull/leave-prompt.ts'
import { logger } from '../../src/shared/logger.ts'
import { ENTRIES, SET } from './app-cull.ts'
import { cullWith, THREE_REJECTED } from './cull-sidecars-fake.ts'

/** A cull whose sidecar read answers only when `answer` is called. */
function pendingCull() {
	let answer!: (decisions: Map<string, Decision>) => void
	const fake = cullWith({ takenOver: new Promise((resolve) => {
		answer = resolve
	}) })
	return { ...fake, answer }
}

describe('useCull: a photo whose sidecars are not read yet', () => {
	// spec: XMP-003.55
	it('is unread until the read answers, then not', async () => {
		const { cull, open, picture, answer } = pendingCull()

		open(SET, ENTRIES)
		await flushPromises()
		expect([cull.isUnread(picture('IMG_10')), cull.sidecarsLoading.value]).toEqual([true, true])

		answer(new Map())
		await flushPromises()

		expect([cull.isUnread(picture('IMG_10')), cull.sidecarsLoading.value]).toEqual([false, false])
	})

	// spec: XMP-003.55
	it('is read no more as unread when its read fails', async () => {
		const { cull, open, picture, flags } = cullWith()
		flags.api.takeOver = () => Promise.reject(new Error('offline'))

		open(SET, ENTRIES)
		await flushPromises()

		expect(cull.isUnread(picture('IMG_10'))).toBe(false)
	})

	// spec: XMP-003.55
	it('writes a cleared rating of 0 once the read states three stars', async () => {
		const { cull, open, picture, answer, writes } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()

		const step = cull.decide({ kind: 'rating', rating: 0 }, [picture('IMG_10')])
		expect(step).toBeNull()
		expect(writes).toEqual([])
		answer(new Map([['IMG_10', THREE_REJECTED]]))
		await flushPromises()

		expect(writes).toHaveLength(1)
		expect(writes[0]!.map(({ name, decision, fields }) => [name, decision.rating, fields])).toEqual([['IMG_10', 0, ['rating']]])
		expect(cull.decisionOf(picture('IMG_10')).rating).toBe(0)
	})

	// spec: XMP-003.55
	it('writes a colour label only once the read answers', async () => {
		const { cull, open, picture, answer, writes } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()

		const step = cull.decide({ kind: 'colourLabel', colourLabel: 'red' }, [picture('IMG_10')])
		expect(step).toBeNull()
		expect(writes).toEqual([])
		answer(new Map([['IMG_10', THREE_REJECTED]]))
		await flushPromises()

		expect(writes.map((write) => write.map(({ name, decision, fields }) => [name, decision.colourLabel, fields]))).toEqual([[['IMG_10', 'red', ['colourLabel']]]])
	})

	// spec: XMP-003.55
	it('decides a waiting rating after its read failed', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		let fail!: (error: Error) => void
		const { cull, open, picture, writes } = cullWith({ takenOver: new Promise((_resolve, reject) => {
			fail = reject
		}) })
		open(SET, ENTRIES)
		await flushPromises()

		cull.decide({ kind: 'rating', rating: 2 }, [picture('IMG_10')])
		expect(writes).toEqual([])
		fail(new Error('offline'))
		await flushPromises()

		expect(cull.isUnread(picture('IMG_10'))).toBe(false)
		expect(writes.map((write) => write.map(({ name, decision }) => [name, decision.rating]))).toEqual([[['IMG_10', 2]]])
	})

	// spec: XMP-003.55
	it('hands the step of a waiting rating to its caller once the read answered', async () => {
		const { cull, open, picture, answer } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()
		const deferred = vi.fn()

		expect(cull.decide({ kind: 'rating', rating: 2 }, [picture('IMG_10')], deferred)).toBeNull()
		expect(deferred).not.toHaveBeenCalled()
		answer(new Map())
		await flushPromises()

		expect(deferred).toHaveBeenCalledTimes(1)
		expect(deferred.mock.calls[0]![0]).toMatchObject({ names: ['IMG_10'] })
	})

	// spec: XMP-003.55
	it('drops a waiting rating when the cull opened again meanwhile', async () => {
		const { cull, open, picture, answer, writes } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 2 }, [picture('IMG_10')])

		open(SET, ENTRIES)
		answer(new Map())
		await flushPromises()

		expect(writes).toEqual([])
		expect(cull.decisionOf(picture('IMG_10')).rating).toBe(0)
	})

	// spec: XMP-003.30
	it('flushes a waiting rating only once its read answered and it is written', async () => {
		const { cull, open, picture, answer, writes } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 2 }, [picture('IMG_10')])

		let flushed = false
		const flushing = cull.flushSteps().then(() => (flushed = true))
		await flushPromises()
		expect(flushed).toBe(false)
		answer(new Map())
		await flushing

		expect(writes.map((write) => write.map(({ name, decision }) => [name, decision.rating]))).toEqual([[['IMG_10', 2]]])
	})

	// spec: XMP-008.19, XMP-008.24
	it('counts a waiting rating as pending and writes it before a folder switch opens the other folder', async () => {
		const { cull, open, picture, answer, writes } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()
		expect(cull.waitingSteps.value).toBe(0)
		cull.decide({ kind: 'rating', rating: 5 }, [picture('IMG_2')])
		expect(cull.waitingSteps.value).toBe(1)

		const order: unknown[] = []
		const prompt = useLeavePrompt(() => cull.waitingSteps.value, { flush: cull.flushSteps, failures: () => cull.writesFailed.value })
		const switched = prompt.switchFolder(async () => {
			order.push(writes.map((write) => write.map(({ name, decision }) => [name, decision.rating])))
			open(SET, ENTRIES)
		})
		await flushPromises()
		expect(order).toEqual([])
		answer(new Map())
		await switched

		expect(order).toEqual([[[['IMG_2', 5]]]])
		expect(prompt.asking.value).toBe(false)
		expect(cull.waitingSteps.value).toBe(0)
	})

	// spec: XMP-003.30
	it('flushes at once when no step waits', async () => {
		const { cull, writes } = pendingCull()

		await cull.flushSteps()

		expect(writes).toEqual([])
	})

	// spec: XMP-003.55
	it('does not wait for a flag step', async () => {
		const { cull, open, picture } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()

		expect(cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])).not.toBeNull()
	})

	// spec: XMP-003.55
	it('reads the shown photo first', async () => {
		const { cull, open, picture, reads } = pendingCull()
		open(SET, ENTRIES)
		await flushPromises()

		cull.readFirst(picture('IMG_9'))

		expect(reads.at(-1)).toEqual(['IMG_9'])
	})
})
