// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChunkLimits } from '../logic/request-chunks.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { TrashAnswer, TrashRequestPair } from './selection-folders-api.ts'
import type { TrashPair } from './trash-plan.ts'

import { computed, ref, shallowRef } from 'vue'
import { COUNTED_CHUNK_LIMITS, requestChunks } from '../logic/request-chunks.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { trashJobTitle } from './selection-folders-text.ts'

/** Why a copy stayed: a failed re-check (SELFOLDERS-005), the trash service refused it, or it was never sent. */
export type TrashKeptReason = 'originalChanged' | 'originalMissing' | 'notTagged' | 'copyChanged' | 'notInScan' | 'notMoved' | 'unsent'

/** A copy that stayed in its selection folder. */
export interface TrashKept {
	readonly copyId: number
	readonly path: string
	readonly reason: TrashKeptReason
}

/** What a run did: the copies moved of those sent, the bytes freed and each copy kept. */
export interface TrashReport {
	readonly moved: number
	readonly total: number
	readonly freed: number
	readonly kept: readonly TrashKept[]
}

/** What the job needs of the server. */
export interface TrashRunDeps {
	readonly api: { readonly trash: (pairs: readonly TrashRequestPair[]) => Promise<TrashAnswer> }
	readonly limits?: ChunkLimits
}

const TRASHED = 'trashed'
const CHECKS: readonly TrashKeptReason[] = ['originalChanged', 'originalMissing', 'notTagged', 'copyChanged', 'notInScan']

/** The reason of a copy's lead result, null when it was trashed. */
function keptReason(result: string | undefined): TrashKeptReason | null {
	if (result === TRASHED) {
		return null
	}
	return CHECKS.find((check) => check === result) ?? 'notMoved'
}

/** The request body of a pair, without what only the client keeps. */
function requestPair(pair: TrashPair): TrashRequestPair {
	return { copy: pair.copy, original: pair.original }
}

/** The trash job of step 2: chunk by chunk as ADR 0029, *Stop* after the chunk in flight, four ends (SELFOLDERS-005 *The run*, *Ends*). */
export function useCopyTrash(deps: TrashRunDeps, onError: (error: unknown) => void) {
	const status = ref<'idle' | RunState>('idle')
	const report = shallowRef<TrashReport | null>(null)
	const total = ref(0)
	const done = ref(0)
	const inFlight = shallowRef<ReadonlySet<number>>(new Set())
	/** The last run had no answer in time: it may have run on the server. */
	const unanswered = ref(false)
	let stopRequested = false

	const place = computed(() => (status.value === 'idle' ? null : { done: done.value, total: total.value }))

	/** Moves the copies of the pairs that pass the server's re-check to the trash bin. */
	async function start(pairs: readonly TrashPair[]) {
		stopRequested = false
		unanswered.value = false
		status.value = 'running'
		total.value = pairs.length
		done.value = 0
		report.value = null
		const byLead = new Map(pairs.map((pair) => [pair.copy[0]?.fileId, pair]))
		const chunks = requestChunks(pairs.map((pair) => pair.copy), deps.limits ?? COUNTED_CHUNK_LIMITS).map((chunk) => chunk.map((files) => byLead.get(files[0]?.fileId)!))
		const kept: TrashKept[] = []
		let moved = 0
		let freed = 0
		let at = 0
		try {
			for (; at < chunks.length && !stopRequested; at++) {
				const chunk = chunks[at]!
				inFlight.value = new Set(chunk.map((pair) => pair.copyId))
				const answer = await deps.api.trash(chunk.map(requestPair))
				freed += answer.freed
				chunk.forEach((pair, index) => {
					const reason = keptReason(answer.pairs[index]?.[0]?.result)
					if (reason === null) {
						moved += 1
					} else {
						kept.push({ copyId: pair.copyId, path: pair.path, reason })
					}
				})
				done.value += chunk.length
			}
		} catch (error) {
			onError(error)
			unanswered.value = error instanceof RequestTimeoutError
			chunks.slice(at).flat().forEach((pair) => kept.push({ copyId: pair.copyId, path: pair.path, reason: 'unsent' }))
			report.value = { moved, total: pairs.length, freed, kept }
			status.value = moved === 0 ? 'failed' : 'partial'
			return
		} finally {
			inFlight.value = new Set()
		}
		report.value = { moved, total: pairs.length, freed, kept }
		status.value = stopRequested && at < chunks.length ? 'stopped' : kept.length > 0 ? 'partial' : 'done'
	}

	/** Ends the run after the chunk in flight. */
	function stop() {
		if (status.value === 'running') {
			stopRequested = true
			status.value = 'stopping'
		}
	}

	/** Lets the ended job leave the job list. */
	function dismiss() {
		if (status.value !== 'running' && status.value !== 'stopping') {
			status.value = 'idle'
		}
	}

	/** The job strip's row while the run is shown. */
	function row(): JobRow | null {
		const at = place.value
		const current = status.value
		return at === null || current === 'idle' ? null : { title: trashJobTitle(), status: current, done: at.done, total: at.total, detail: '', pausable: false }
	}

	const job: Job = { kind: 'selection-folders-trash', row, stop, dismiss }

	return { status, report, place, inFlight, unanswered, job, start, stop, dismiss }
}
