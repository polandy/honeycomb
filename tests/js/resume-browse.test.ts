// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { first, pending, resumeOn, second, SET, stored, third } from './resume-fixture.ts'

const OTHER: FolderSet = { paths: ['/Other'], subfolders: false }

/** The flow of the set opened in Browse, over a server that answers `positions`. */
async function browsing(positions: () => Promise<unknown> = async () => []) {
	const flow = resumeOn(positions)
	flow.pageView.value = 'browse'
	flow.offer()
	await flushPromises()
	return flow
}

type Flow = Awaited<ReturnType<typeof browsing>>

/** Shows each picture in the loupe in turn. */
async function step(flow: Flow, ...pictures: (typeof first | null)[]) {
	for (const picture of pictures) {
		flow.shown.value = picture
		await flushPromises()
	}
}

async function decide(flow: Flow, decided: number) {
	flow.recorded.value++
	flow.progress.value = { decided, total: 3 }
	await flushPromises()
}

/** Records a decision that leaves the count as it is, such as a rating. */
async function rate(flow: Flow) {
	flow.recorded.value++
	await flushPromises()
}

async function show(flow: Flow, view: 'browse' | 'cull') {
	flow.pageView.value = view
	await flushPromises()
}

describe('useResume in Browse', () => {
	// spec: DECISIONS-002.21, DECISIONS-002.22
	it('saves no position while Browse steps through photos, then the shown photo once the view is Cull', async () => {
		const flow = await browsing()

		await step(flow, first, second, third)
		await decide(flow, 1)
		expect(flow.saved).toEqual([])

		await show(flow, 'cull')
		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 4, decided: 1, total: 3 }])
	})

	// spec: DECISIONS-002.22
	it('saves the focused photo by the first decision in the grid after the switch to Cull', async () => {
		const flow = await browsing()
		await step(flow, first, null)
		flow.focused.value = 3

		await show(flow, 'cull')
		expect(flow.saved).toEqual([])
		await decide(flow, 1)

		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 3, decided: 1, total: 3 }])
	})

	it('waits for the stored positions before a decision after the switch makes a new one', async () => {
		let answer = (_positions: unknown) => {}
		const flow = await browsing(() => new Promise((resolve) => (answer = resolve)))
		flow.focused.value = 1
		await show(flow, 'cull')
		await decide(flow, 2)
		expect(flow.saved).toEqual([])

		answer([stored(4)])
		await flushPromises()

		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 4, decided: 2, total: 3 }])
	})

	// spec: DECISIONS-002.22
	it('saves the focused photo by a first decision that leaves the count as it is', async () => {
		const flow = await browsing()
		await decide(flow, 1)
		await show(flow, 'cull')
		flow.focused.value = 3
		expect(flow.saved).toEqual([])

		await rate(flow)

		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 3, decided: 1, total: 3 }])
	})

	// spec: DECISIONS-002.22
	it('saves the first grid decision of a folder set that opened by section, without an offer', async () => {
		const flow = resumeOn(async () => [])
		flow.folderSet.value = OTHER
		await show(flow, 'browse')
		flow.focused.value = 3
		await show(flow, 'cull')

		await decide(flow, 2)

		expect(flow.saved).toEqual([{ folderSet: OTHER, fileId: 3, decided: 2, total: 3 }])
	})

	it('keeps the stored count of a folder set that opened by section, whose photos are still being listed', async () => {
		const flow = resumeOn(async () => [stored(4, OTHER)])
		flow.folderSet.value = OTHER
		flow.progress.value = { decided: 0, total: 0 }
		await show(flow, 'browse')

		await show(flow, 'cull')
		flow.progress.value = { decided: 1, total: 2 }
		await flushPromises()
		await rate(flow)

		expect(flow.saved).toEqual([])
	})

	// spec: DECISIONS-002.21
	it('leaves a stored position alone while looking, and keeps its count in step with a decision at its own picture', async () => {
		const flow = await browsing(async () => [stored(4)])

		await step(flow, first, second)
		expect(flow.saved).toEqual([])
		await decide(flow, 2)

		expect(flow.saved).toEqual([{ folderSet: SET, fileId: 4, decided: 2, total: 3 }])
	})

	// spec: DECISIONS-002.21
	it('stops saving the shown photo when a cull switches to Browse', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()
		await step(flow, first)

		await show(flow, 'browse')
		await step(flow, second, third)
		expect(flow.saved.map(({ fileId }) => fileId)).toEqual([1])

		await show(flow, 'cull')
		expect(flow.saved.map(({ fileId }) => fileId)).toEqual([1, 4])
	})

	it('saves nothing of the folder set before for one that opened without an offer', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()
		await step(flow, first, null)

		flow.folderSet.value = OTHER
		await show(flow, 'browse')
		await decide(flow, 2)

		expect(flow.saved.map(({ folderSet }) => folderSet)).toEqual([SET])
	})
})

describe('useResume and the active time of Browse', () => {
	// spec: BROWSE-002.13
	it('counts no active time of looking, but the seconds of the cull before it', async () => {
		const flow = resumeOn(async () => [])
		flow.offer()
		await flushPromises()
		await step(flow, first)
		flow.act(90)
		await show(flow, 'browse')
		flow.act(600)
		await step(flow, second)

		await show(flow, 'cull')

		expect(flow.seconds).toEqual([0, 90])
	})

	it('drops the seconds from before a folder that opened in Browse', async () => {
		const flow = resumeOn(async () => [])
		flow.act(20)
		flow.pageView.value = 'browse'
		flow.offer()
		await flushPromises()
		await step(flow, first)
		flow.act(600)

		await show(flow, 'cull')

		expect(flow.seconds).toEqual([0])
	})

	it('drops the seconds of looking when another folder set opens', async () => {
		const flow = await browsing()
		await step(flow, first, null)
		flow.act(600)

		flow.folderSet.value = OTHER
		flow.pageView.value = 'cull'
		flow.offer()
		await step(flow, second)

		expect(flow.seconds).toEqual([0])
	})

	// spec: STATS-001.93
	it('counts no time of the looking before the first decision, also with the cull before it kept', async () => {
		const flow = resumeOn(async () => [stored(4)])
		flow.offer()
		await flushPromises()
		await step(flow, first, null)
		flow.act(90)
		await show(flow, 'browse')
		flow.act(600)

		await decide(flow, 2)
		flow.act(30)
		await show(flow, 'cull')
		await step(flow, second)

		expect(flow.seconds.reduce((sum, seconds) => sum + seconds, 0)).toBe(120)
	})

	// spec: STATS-001.93
	it('saves no looking time with the count of the first decision', async () => {
		const flow = await browsing(async () => [stored(4)])
		flow.act(600)

		await decide(flow, 2)

		expect(flow.seconds).toEqual([0])
	})

	// spec: STATS-001.93
	it('takes a first decision that changes only the count, such as a delete, as the start of the time', async () => {
		const flow = await browsing(async () => [stored(4)])
		await step(flow, first)
		flow.act(600)

		flow.progress.value = { decided: 1, total: 2 }
		await flushPromises()

		expect(flow.seconds.at(-1)).toBe(0)
	})

	// spec: STATS-001.93
	it('saves no looking time with a count that grows without a decision, as a large subtree is listed', async () => {
		const flow = resumeOn(async () => [stored(4)])
		flow.offer()
		await flushPromises()
		await step(flow, first)
		await decide(flow, 2)
		await step(flow, null)
		await show(flow, 'browse')
		flow.act(600)

		flow.progress.value = { decided: 2, total: 5 }
		await flushPromises()

		expect(flow.seconds.at(-1)).toBe(0)
	})

	// spec: STATS-001.39, STATS-001.93
	it('keeps the seconds of a cull save that fails while Browse only looks', async () => {
		const first90 = pending()
		let saves = 0
		const flow = resumeOn(async () => [], () => (saves++ === 0 ? first90.promise : Promise.resolve()))
		flow.offer()
		await flushPromises()
		flow.act(90)
		await step(flow, first)
		await show(flow, 'browse')

		first90.settle(true)
		await flushPromises()
		flow.act(600)
		await rate(flow)
		await show(flow, 'cull')
		await step(flow, second)

		expect([flow.seconds[0], flow.seconds.slice(1).reduce((sum, seconds) => sum + seconds, 0)]).toEqual([90, 90])
	})

	// spec: BROWSE-002.13, STATS-001.93
	it('keeps the seconds after the first decision of a visit that only rated, also past a later one', async () => {
		const flow = await browsing()
		await step(flow, first)
		flow.act(60)
		await rate(flow)
		flow.act(40)
		await rate(flow)

		await show(flow, 'cull')
		await step(flow, second)

		expect(flow.seconds).toEqual([40, 0])
	})

	// spec: STATS-001.93
	it('leaves the looking time of a new visit out again after a visit that decided', async () => {
		const flow = await browsing()
		await rate(flow)
		flow.act(20)
		await show(flow, 'cull')
		await show(flow, 'browse')
		flow.act(600)
		await rate(flow)

		await show(flow, 'cull')
		await step(flow, second)

		expect(flow.seconds).toEqual([20])
	})
})
