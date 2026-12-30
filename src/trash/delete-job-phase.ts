// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueueEnd } from '../logic/delete-queue.ts'
import type { JobRow } from '../shared/jobs.ts'
import type { DeletePhase } from './delete-job-text.ts'

import { DELETE_PHASE } from './delete-job-text.ts'

/** The strip's buttons and the panel's footer actions. */
export type DeleteJobAction = 'stop' | 'hide' | 'restore' | 'retry' | 'close'

/** The colour of the strip in a phase. */
export type DeleteTone = 'ok' | 'warn' | 'error' | 'neutral'

/** What decides the phase of a shown run. */
export interface PhaseFacts {
	readonly restoring: boolean
	readonly restored: boolean
	readonly asking: boolean
	readonly end: QueueEnd | null
	readonly stopping: boolean
	readonly done: number
}

/** The phase of a shown run: a restore and a waiting decision come before its end, *checking* lasts until the first answer. */
export function phaseOf(facts: PhaseFacts): DeletePhase {
	const phases: readonly (readonly [boolean, DeletePhase])[] = [[facts.restoring, DELETE_PHASE.restoring], [facts.restored, DELETE_PHASE.restored], [facts.asking, DELETE_PHASE.asking]]
	const shown = phases.find(([holds]) => holds)?.[1] ?? facts.end
	return shown ?? (facts.stopping ? DELETE_PHASE.stopping : facts.done === 0 ? DELETE_PHASE.checking : DELETE_PHASE.running)
}

/** One folder row's state in the panel. */
export type FolderState = 'queued' | 'current' | 'done' | 'partial' | 'failed'

/** The strip's colour: green done, amber partial, red failed, else neutral. */
export function phaseTone(phase: DeletePhase | null): DeleteTone {
	switch (phase) {
		case DELETE_PHASE.done:
		case DELETE_PHASE.restored:
			return 'ok'
		case DELETE_PHASE.partial:
			return 'warn'
		case DELETE_PHASE.failed:
			return 'error'
		default:
			return 'neutral'
	}
}

/** The panel's actions in a phase; *Try again* where `retryable` photos failed. */
export function phaseActions(phase: DeletePhase | null, restorable: number, retryable: number): DeleteJobAction[] {
	switch (phase) {
		case DELETE_PHASE.checking:
		case DELETE_PHASE.running:
		case DELETE_PHASE.asking:
			return ['stop', 'hide']
		case DELETE_PHASE.done:
		case DELETE_PHASE.stopped:
			return restorable > 0 ? ['restore', 'close'] : ['close']
		case DELETE_PHASE.partial:
			return restorable > 0 ? ['restore', 'retry', 'close'] : ['retry', 'close']
		case DELETE_PHASE.failed:
			return retryable > 0 ? ['retry', 'close'] : ['close']
		case DELETE_PHASE.restored:
			return ['close']
		default:
			return []
	}
}

/** A folder row's state: failed or partial with failures, done when all answered, current while its photos are sent. */
export function folderState(done: number, failed: number, total: number, current: boolean): FolderState {
	if (failed > 0 && done === total) {
		return failed === total ? 'failed' : 'partial'
	}
	if (done === total) {
		return 'done'
	}
	return current ? 'current' : 'queued'
}

/** The job status Background jobs shows for a phase. */
export function jobStatus(phase: DeletePhase): JobRow['status'] {
	switch (phase) {
		case DELETE_PHASE.done:
		case DELETE_PHASE.restored:
			return 'done'
		case DELETE_PHASE.partial:
		case DELETE_PHASE.stopped:
		case DELETE_PHASE.failed:
		case DELETE_PHASE.stopping:
			return phase
		default:
			return 'running'
	}
}
