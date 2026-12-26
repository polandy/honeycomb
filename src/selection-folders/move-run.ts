import type { MoveRequestFile } from '../logic/move-plan.ts'
import type { MoveResponseFile } from '../logic/move-report.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChunkLimits } from '../logic/request-chunks.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { MovePhoto } from './trip-move-plan.ts'

import { computed, ref, shallowRef } from 'vue'
import { moveFailureOf } from '../logic/move-report.ts'
import { COUNTED_CHUNK_LIMITS, requestChunks } from '../logic/request-chunks.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { moveJobTitle } from './selection-folders-move-text.ts'

/** Why a photo stayed: its name is taken in the target, the move failed or it was never sent. */
export type MoveKeptReason = 'nameTaken' | 'failed' | 'unsent'

/** A photo that stayed in its selection folder. */
export interface MoveKept {
	readonly leadId: number
	readonly path: string
	readonly reason: MoveKeptReason
}

/** What a run did: the photos moved of those sent, each one kept, and the request that puts every moved file back. */
export interface MoveReport {
	readonly moved: number
	readonly total: number
	readonly kept: readonly MoveKept[]
	readonly undo: readonly (readonly MoveRequestFile[])[]
}

/** What the job needs of the server: the app's move endpoint as it is (MOVE-002). */
export interface MoveRunDeps {
	readonly api: { readonly move: (pictures: readonly (readonly MoveRequestFile[])[]) => Promise<MoveResponseFile[][]> }
	readonly limits?: ChunkLimits
}

const TAKEN = 'exists'

/** The files of the photo that moved, back to where each came from. */
function undoFiles(photo: MovePhoto, answers: ReadonlyMap<number, MoveResponseFile>): MoveRequestFile[] {
	return photo.files.flatMap((file, index) => {
		const answer = answers.get(file.fileId)
		return answer !== undefined && moveFailureOf(answer) === null ? [{ fileId: answer.newFileId!, etag: answer.etag!, path: photo.from[index]! }] : []
	})
}

/** The move job of step 3: chunk by chunk as ADR 0029, *Stop* after the chunk in flight, and *Undo* through the same endpoint (SELFOLDERS-006 *The run*). */
export function useSelectionMove(deps: MoveRunDeps, onError: (error: unknown) => void) {
	const status = ref<'idle' | RunState>('idle')
	const report = shallowRef<MoveReport | null>(null)
	const total = ref(0)
	const done = ref(0)
	const inFlight = shallowRef<ReadonlySet<number>>(new Set())
	/** The last run had no answer in time: it may have run on the server. */
	const unanswered = ref(false)
	let stopRequested = false

	const place = computed(() => (status.value === 'idle' ? null : { done: done.value, total: total.value }))

	/** Moves the photos into their targets; a name already taken stays where it is. */
	async function start(photos: readonly MovePhoto[]) {
		stopRequested = false
		unanswered.value = false
		status.value = 'running'
		total.value = photos.length
		done.value = 0
		report.value = null
		const byLead = new Map(photos.map((photo) => [photo.files[0]?.fileId, photo]))
		const chunks = requestChunks(photos.map((photo) => photo.files), deps.limits ?? COUNTED_CHUNK_LIMITS).map((chunk) => chunk.map((files) => byLead.get(files[0]?.fileId)!))
		const kept: MoveKept[] = []
		const undo: MoveRequestFile[][] = []
		let moved = 0
		let at = 0
		try {
			for (; at < chunks.length && !stopRequested; at++) {
				const chunk = chunks[at]!
				inFlight.value = new Set(chunk.map((photo) => photo.leadId))
				const answers = new Map((await deps.api.move(chunk.map((photo) => photo.files))).flat().map((answer) => [answer.fileId, answer]))
				for (const photo of chunk) {
					const failures = photo.files.map((file) => (answers.has(file.fileId) ? moveFailureOf(answers.get(file.fileId)!) : 'failed'))
					const failure = failures.find((one) => one !== null)
					const back = undoFiles(photo, answers)
					if (back.length > 0) {
						undo.push(back)
					}
					if (failure === undefined) {
						moved += 1
					} else {
						kept.push({ leadId: photo.leadId, path: photo.path, reason: failure === TAKEN ? 'nameTaken' : 'failed' })
					}
				}
				done.value += chunk.length
			}
		} catch (error) {
			onError(error)
			unanswered.value = error instanceof RequestTimeoutError
			chunks.slice(at).flat().forEach((photo) => kept.push({ leadId: photo.leadId, path: photo.path, reason: 'unsent' }))
			report.value = { moved, total: photos.length, kept, undo }
			status.value = moved === 0 ? 'failed' : 'partial'
			return
		} finally {
			inFlight.value = new Set()
		}
		report.value = { moved, total: photos.length, kept, undo }
		status.value = stopRequested && at < chunks.length ? 'stopped' : kept.length > 0 ? 'partial' : 'done'
	}

	/** *Undo*: puts the moved files back where they came from, and says how many photos came back and how many did not. */
	async function undoMove(): Promise<{ moved: number, failed: number }> {
		const pictures = report.value?.undo ?? []
		let back = 0
		let failed = 0
		for (const chunk of requestChunks(pictures, deps.limits ?? COUNTED_CHUNK_LIMITS)) {
			try {
				const answers = (await deps.api.move(chunk)).map((files) => files.every((file) => moveFailureOf(file) === null))
				back += answers.filter(Boolean).length
				failed += answers.filter((whole) => !whole).length
			} catch (error) {
				onError(error)
				failed += chunk.length
			}
		}
		return { moved: back, failed }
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
		return at === null || current === 'idle' ? null : { title: moveJobTitle(), status: current, done: at.done, total: at.total, detail: '', pausable: false }
	}

	const job: Job = { kind: 'selection-folders-move', row, stop, dismiss }

	return { status, report, place, inFlight, unanswered, job, start, stop, dismiss, undo: undoMove }
}
