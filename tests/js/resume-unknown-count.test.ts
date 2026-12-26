// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { first, resumeOn, second, SET, stored, third } from './resume-fixture.ts'

/** The flow of a set whose folder rows could not be read, with a stored position of 1 of 3 at the first picture. */
async function unreadable(positions: () => Promise<unknown> = async () => [stored(1)]) {
	const flow = resumeOn(positions)
	flow.unknown.value = true
	flow.progress.value = { decided: 0, total: 3 }
	flow.offer()
	await flushPromises()
	return flow
}

describe('useResume while the count state is unknown', () => {
	// spec: DECISIONS-002.27
	it('saves the picture the loupe shows with the stored count', async () => {
		const flow = await unreadable()

		flow.shown.value = second
		await flushPromises()

		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 3, decided: 1, total: 3 }])
	})

	// spec: DECISIONS-002.27
	it('saves nothing after a decision in the grid, then the final count once the rows are read', async () => {
		const flow = await unreadable()

		flow.progress.value = { decided: 2, total: 3 }
		await flushPromises()
		expect(flow.saved).toEqual([])

		flow.unknown.value = false
		await flushPromises()
		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 1, decided: 2, total: 3 }])
	})

	// spec: DECISIONS-002.27
	it('saves no count of a set without a stored position until the count is final', async () => {
		const flow = await unreadable(async () => [])

		flow.shown.value = first
		await flushPromises()
		expect(flow.saved).toEqual([])

		flow.unknown.value = false
		await flushPromises()
		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 1, decided: 0, total: 3 }])
	})

	// spec: DECISIONS-002.27
	it('saves nothing when the stored positions cannot be read either', async () => {
		const flow = await unreadable(async () => {
			throw new Error('offline')
		})

		flow.shown.value = first
		await flushPromises()

		expect(flow.saved).toEqual([])
	})

	// spec: DECISIONS-002.27
	it('keeps the stored count when the loupe shows a picture before the positions answer', async () => {
		let answer = (_positions: unknown[]) => {}
		const flow = resumeOn(() => new Promise((resolve) => {
			answer = resolve
		}))
		flow.unknown.value = true
		flow.resumeAt(1)
		flow.shown.value = third
		await flushPromises()
		expect(flow.saved).toEqual([])

		answer([stored(1)])
		await flushPromises()
		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 4, decided: 1, total: 3 }])
	})

	// spec: DECISIONS-002.27
	it.each([
		['before', false],
		['after', true],
	])('keeps the count saved last, with the positions answering %s that save', async (_, late) => {
		let answer = (_positions: unknown[]) => {}
		const flow = resumeOn(() => new Promise((resolve) => {
			answer = resolve
		}))
		flow.offer()
		if (!late) {
			answer([stored(1)])
			await flushPromises()
		}
		flow.progress.value = { decided: 2, total: 3 }
		flow.shown.value = first
		await flushPromises()
		if (late) {
			answer([stored(1)])
			await flushPromises()
		}

		flow.unknown.value = true
		flow.progress.value = { decided: 0, total: 3 }
		flow.shown.value = second
		await flushPromises()

		expect(flow.saved.at(-1)).toEqual({ folderSet: SET, fileId: 3, decided: 2, total: 3 })
	})
})
