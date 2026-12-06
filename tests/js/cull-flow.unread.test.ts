// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../src/logic/decision.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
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
