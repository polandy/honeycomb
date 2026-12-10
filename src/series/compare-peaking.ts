// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Side } from '../logic/compare-pair.ts'
import type { ShareRect } from '../logic/compare-view.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { PeakingAnswer, PeakingRequest } from './peaking-job.ts'

import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import { sharperHint } from '../logic/focus-peaking.ts'

/** What a side's peaking filters: its full image, whether that is a RAW's embedded preview, and its visible part. */
export interface PeakingTarget {
	readonly url: string
	readonly embeddedPreview: boolean
	readonly part: ShareRect
	readonly display: Size
}

/** The part of a Web Worker the peaking uses. */
export interface PeakingWorker {
	onmessage: ((event: MessageEvent<PeakingAnswer>) => void) | null
	postMessage(request: PeakingRequest): void
	terminate(): void
}

/** A side's last answer and the part it is of. */
export interface PeakingResult {
	readonly part: ShareRect
	readonly answer: PeakingAnswer
}

/** A side's request in flight and the URL of its result. */
interface SideState {
	inFlight: PeakingRequest | null
	url: string | null
}

const SIDES: readonly Side[] = [0, 1]

/** The browser's peaking worker (ADR 0095). */
export function startPeakingWorker(): PeakingWorker {
	return new Worker(new URL('./peaking-worker.ts', import.meta.url), { type: 'module' })
}

/** Focus peaking and the sharper hint of the two sides, one request per side in flight, the latest view measured next (SERIES-010.16 to SERIES-010.19). */
export function useComparePeaking(targets: () => readonly [PeakingTarget | null, PeakingTarget | null], start: () => PeakingWorker, failed: (side: Side, error: unknown) => void) {
	const results = shallowRef<readonly [PeakingResult | null, PeakingResult | null]>([null, null])
	const sides: [SideState, SideState] = [{ inFlight: null, url: null }, { inFlight: null, url: null }]
	let worker: PeakingWorker | null = null
	let nextId = 0

	/** Sets one side's result. */
	function setResult(side: Side, result: PeakingResult | null) {
		const next: [PeakingResult | null, PeakingResult | null] = [results.value[0], results.value[1]]
		next[side] = result
		results.value = next
	}

	/** Whether a side's target differs from the request it sent. */
	function differs(target: PeakingTarget, request: PeakingRequest): boolean {
		return request.url !== target.url || JSON.stringify([request.part, request.display]) !== JSON.stringify([target.part, target.display])
	}

	/** Sends a side's current target unless one is in flight; a changed photo drops its result. */
	function send(side: Side) {
		const target = targets()[side]
		const state = sides[side]
		if (target?.url !== state.url) {
			state.url = target?.url ?? null
			setResult(side, null)
		}
		if (target === null || state.inFlight !== null) {
			return
		}
		worker ??= start()
		worker.onmessage = ({ data }) => answered(data)
		state.inFlight = { id: nextId++, ...target }
		worker.postMessage(state.inFlight)
	}

	/** Keeps an answer for the photo still shown and sends the view that changed meanwhile. */
	function answered(answer: PeakingAnswer) {
		const side = SIDES.find((each) => sides[each].inFlight?.id === answer.id)
		if (side === undefined) {
			return
		}
		const request = sides[side].inFlight!
		sides[side].inFlight = null
		if (answer.result === 'failed') {
			failed(side, answer.error)
		}
		if (request.url === sides[side].url) {
			setResult(side, { part: request.part, answer })
		}
		const target = targets()[side]
		if (target !== null && differs(target, request)) {
			send(side)
		}
	}

	watch(targets, () => SIDES.forEach(send), { immediate: true })
	onScopeDispose(() => worker?.terminate())

	const hint = computed(() => {
		const valueOf = (result: PeakingResult | null) => (result?.answer.result === 'measured' ? result.answer.sharpness : null)
		return sharperHint([valueOf(results.value[0]), valueOf(results.value[1])])
	})

	return { results, hint }
}
