// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PeakingTarget } from '../../src/series/compare-peaking.ts'
import type { PeakingAnswer, PeakingRequest } from '../../src/series/peaking-job.ts'

import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useComparePeaking } from '../../src/series/compare-peaking.ts'

const MASK = { width: 3, height: 3, mask: new Uint8Array(9), share: 0 }

/** A worker that records its requests and answers when told. */
function fakeWorker() {
	const worker = {
		onmessage: null as ((event: MessageEvent<PeakingAnswer>) => void) | null,
		posted: [] as PeakingRequest[],
		postMessage: vi.fn((request: PeakingRequest) => worker.posted.push(request)),
		terminate: vi.fn(),
		answer: (answer: PeakingAnswer) => worker.onmessage!({ data: answer } as MessageEvent<PeakingAnswer>),
	}
	return worker
}

/** A target of a URL at a part starting at `x`. */
const target = (url: string, x = 0): PeakingTarget => ({ url, embeddedPreview: false, part: { x, y: 0, width: 0.5, height: 0.5 }, display: { width: 100, height: 100 } })

/** The peaking of two targets that can be changed. */
function setUp(first: readonly [PeakingTarget | null, PeakingTarget | null] = [null, null]) {
	const targets = shallowRef(first)
	const worker = fakeWorker()
	const start = vi.fn(() => worker)
	const failed = vi.fn()
	const scope = effectScope()
	const peaking = scope.run(() => useComparePeaking(() => targets.value, start, failed))!
	return { targets, worker, start, failed, scope, peaking }
}

/** A measured answer. */
const measured = (id: number, sharpness: number): PeakingAnswer => ({ id, result: 'measured', mask: MASK, sharpness })

describe('useComparePeaking', () => {
	// spec: SERIES-010.17
	it('starts the worker only once peaking or the hint is on and ends it with the compare', async () => {
		const { targets, start, worker, scope } = setUp()
		await nextTick()
		expect(start).not.toHaveBeenCalled()

		targets.value = [target('/a'), target('/b')]
		await nextTick()

		expect(start).toHaveBeenCalledOnce()
		expect(worker.posted.map(({ url }) => url)).toEqual(['/a', '/b'])
		scope.stop()
		expect(worker.terminate).toHaveBeenCalledOnce()
	})

	// spec: SERIES-010.17
	it('measures the newer view when the answer to an older one arrives, never two at once', async () => {
		const { targets, worker, peaking } = setUp([target('/a'), null])
		await nextTick()
		targets.value = [target('/a', 0.1), null]
		await nextTick()
		targets.value = [target('/a', 0.2), null]
		await nextTick()
		expect(worker.posted).toHaveLength(1)

		worker.answer(measured(worker.posted[0]!.id, 5))

		expect(peaking.results.value[0]).toEqual({ part: target('/a').part, answer: measured(worker.posted[0]!.id, 5) })
		expect(worker.posted.map(({ part }) => part.x)).toEqual([0, 0.2])
		worker.answer(measured(worker.posted[1]!.id, 6))
		expect(peaking.results.value[0]!.part.x).toBe(0.2)
		expect(worker.posted).toHaveLength(2)
	})

	// spec: SERIES-010.17
	it('drops the mask of another photo and of a side turned off', async () => {
		const { targets, worker, peaking } = setUp([target('/a'), target('/b')])
		await nextTick()
		worker.answer(measured(worker.posted[1]!.id, 5))
		targets.value = [target('/b'), target('/a')]
		await nextTick()
		expect(peaking.results.value).toEqual([null, null])

		worker.answer(measured(worker.posted[0]!.id, 5))
		expect(peaking.results.value).toEqual([null, null])
		targets.value = [null, null]
		await nextTick()
		expect(peaking.results.value).toEqual([null, null])
	})

	// spec: SERIES-010.18
	it('gives the sharper hint once both sides are measured', async () => {
		const { worker, peaking } = setUp([target('/a'), target('/b')])
		await nextTick()
		expect(peaking.hint.value).toBeNull()

		worker.answer(measured(worker.posted[0]!.id, 100))
		worker.answer(measured(worker.posted[1]!.id, 112))

		expect(peaking.hint.value).toEqual({ kind: 'sharper', side: 1, percent: 12 })
	})

	// spec: SERIES-010.19
	it('names no side while one is skipped', async () => {
		const { worker, peaking } = setUp([target('/a'), target('/b')])
		await nextTick()

		worker.answer(measured(worker.posted[0]!.id, 100))
		worker.answer({ id: worker.posted[1]!.id, result: 'skipped', pixels: 240_000 })

		expect(peaking.results.value[1]!.answer).toEqual({ id: worker.posted[1]!.id, result: 'skipped', pixels: 240_000 })
		expect(peaking.hint.value).toBeNull()
	})

	// spec: SERIES-010.17
	it('reports a failed side with its error', async () => {
		const { worker, failed } = setUp([null, target('/b')])
		await nextTick()

		worker.answer({ id: worker.posted[0]!.id, result: 'failed', error: new Error('Full image answered 404') })

		expect(failed).toHaveBeenCalledWith(1, new Error('Full image answered 404'))
	})
})
