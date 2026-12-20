// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { first, resumeOn, second, SET, stored, third } from './resume-fixture.ts'

describe('useResume', () => {
	// spec: DECISIONS-002.7
	it('offers to continue at the stored picture of the folder set and opens the loupe there', async () => {
		const flow = resumeOn(async () => [stored(9, { paths: ['/Other'], subfolders: false }), stored(3)])

		flow.offer()
		await flushPromises()

		expect(flow.offered.value).toBe(true)
		expect(flow.resumeName.value).toBe('B')
		flow.resume()
		expect(flow.opened).toEqual([1])
	})

	// spec: DECISIONS-002.14
	it('closes the offer once the loupe shows a picture, or when the user moves on in the grid', async () => {
		const flow = resumeOn(async () => [stored(3)])
		flow.offer()
		await flushPromises()

		expect(flow.offered.value).toBe(true)
		flow.shown.value = first
		await flushPromises()
		expect(flow.offered.value).toBe(false)

		flow.shown.value = null
		flow.offer()
		await flushPromises()
		expect(flow.offered.value).toBe(true)
		flow.dismiss()
		expect(flow.offered.value).toBe(false)
	})

	// spec: DECISIONS-002.14
	it('takes the offer away when another folder set is opened without a stored position', async () => {
		let answer: unknown[] = [stored(3)]
		const flow = resumeOn(async () => answer)
		flow.offer()
		await flushPromises()
		expect(flow.offered.value).toBe(true)

		answer = []
		flow.offer()
		await flushPromises()
		expect(flow.offered.value).toBe(false)

		answer = [stored(3)]
		flow.offer()
		await flushPromises()
		flow.resumeAt(3)
		expect(flow.offered.value).toBe(false)
	})

	// spec: DECISIONS-002.14
	it('closes the offer when the user decides, and keeps it for a progress that only reloads', async () => {
		const flow = resumeOn(async () => [stored(3)])
		flow.offer()
		await flushPromises()

		flow.progress.value = { decided: 0, total: 4 }
		await flushPromises()
		expect(flow.offered.value).toBe(true)

		flow.progress.value = { decided: 1, total: 4 }
		await flushPromises()
		expect(flow.offered.value).toBe(false)
	})

	// spec: DECISIONS-002.7
	it('saves the shown picture with the progress, and again when the progress changes', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()

		flow.shown.value = second
		await flushPromises()
		flow.shown.value = null
		flow.progress.value = { decided: 1, total: 3 }
		await flushPromises()

		expect(flow.saved).toEqual([
			{ folderSet: SET, fileId: 3, decided: 0, total: 3 },
			{ folderSet: SET, fileId: 3, decided: 1, total: 3 },
		])
		expect(flow.resumeName.value).toBe('B')
	})

	// spec: DECISIONS-002.10
	it('offers nothing for a folder set without a position or a picture no longer in it', async () => {
		for (const answer of [[], [stored(9)], { positions: [] }]) {
			const flow = resumeOn(async () => answer)
			flow.offer()
			await flushPromises()

			expect(flow.offered.value).toBe(false)
			expect(flow.resumeName.value).toBeNull()
			flow.resume()
			expect(flow.opened).toEqual([])
		}
	})

	// spec: DECISIONS-002.10
	it('saves nothing before a picture of the open cull was shown when the folder set has no position', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()
		flow.progress.value = { decided: 2, total: 3 }
		await flushPromises()

		expect(flow.saved).toEqual([])
	})

	// spec: DECISIONS-002.24
	it('saves the stored picture with the toolbar\'s new count when photos are decided in the grid, once the count is final', async () => {
		const flow = resumeOn(async () => [stored(3)])
		flow.progress.value = { decided: 1, total: 3 }
		flow.offer()
		await flushPromises()
		expect(flow.saved).toEqual([])

		flow.reading.value = true
		flow.progress.value = { decided: 2, total: 3 }
		await flushPromises()
		expect(flow.saved).toEqual([])
		flow.reading.value = false
		await flushPromises()
		flow.progress.value = { decided: 1, total: 3 }
		await flushPromises()

		expect(flow.saved.map(({ fileId, decided, total }) => [fileId, decided, total])).toEqual([[3, 2, 3], [3, 1, 3]])
	})

	// spec: DECISIONS-002.10, DECISIONS-002.24
	it('saves the toolbar\'s count with the stored file of a position whose picture is gone, though it offers nothing', async () => {
		const flow = resumeOn(async () => [stored(99)])
		flow.offer()
		await flushPromises()
		expect(flow.offered.value).toBe(false)

		flow.progress.value = { decided: 2, total: 3 }
		await flushPromises()

		expect(flow.saved.map(({ fileId, decided, total }) => [fileId, decided, total])).toEqual([[99, 0, 3], [99, 2, 3]])
	})

	// spec: DECISIONS-002.10, DECISIONS-002.24
	it('saves the toolbar\'s count when a position from Recent opens no picture, and nothing for a folder set without a position', async () => {
		const flow = resumeOn(async () => [stored(99)])
		flow.resumeAt(99)
		await flushPromises()
		expect(flow.opened).toEqual([])

		flow.progress.value = { decided: 2, total: 3 }
		await flushPromises()
		expect(flow.saved.map(({ fileId, decided, total }) => [fileId, decided, total])).toEqual([[99, 0, 3], [99, 2, 3]])

		const unstored = resumeOn(async () => [stored(99, { paths: ['/Other'], subfolders: false })])
		unstored.resumeAt(99)
		await flushPromises()
		unstored.progress.value = { decided: 2, total: 3 }
		await flushPromises()
		expect(unstored.saved).toEqual([])
	})

	it('does not offer once the user has moved on, nor for a folder set opened since', async () => {
		let answer = (_positions: unknown) => {}
		const flow = resumeOn(() => new Promise((resolve) => (answer = resolve)))
		flow.offer()
		flow.shown.value = third
		await nextTick()
		answer([stored(3)])
		await flushPromises()
		expect(flow.offered.value).toBe(false)
		expect(flow.resumeName.value).toBe('C')

		flow.offer()
		const stale = answer
		flow.offer()
		stale([stored(3)])
		await flushPromises()
		expect(flow.offered.value).toBe(false)
	})

	// spec: DECISIONS-002.8
	it('opens the loupe at a position from Recent without the offer, and drops an offer in flight', async () => {
		let answer = (_positions: unknown) => {}
		const flow = resumeOn(() => new Promise((resolve) => (answer = resolve)))
		flow.offer()

		flow.resumeAt(3)
		answer([stored(4)])
		await flushPromises()

		expect(flow.opened).toEqual([1])
		expect(flow.offered.value).toBe(false)
		expect(flow.resumeName.value).toBe('B')
	})

	// spec: DECISIONS-002.10
	it('opens nothing from Recent for a picture no longer in the folder set', () => {
		const flow = resumeOn(async () => [])

		flow.resumeAt(99)

		expect(flow.opened).toEqual([])
		expect(flow.resumeName.value).toBeNull()
	})
})
