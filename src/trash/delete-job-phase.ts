// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobRow } from '../shared/jobs.ts'
import type { DeletePhase } from './delete-job-text.ts'

/** The strip's buttons and the panel's footer actions. */
export type DeleteJobAction = 'stop' | 'hide' | 'restore' | 'retry' | 'close' | 'resume' | 'cancel'

/** The colour of the strip in a phase. */
export type DeleteTone = 'ok' | 'warn' | 'error' | 'neutral'

/** One folder row's state in the panel. */
export type FolderState = 'queued' | 'current' | 'done' | 'partial' | 'failed'

/** The strip's colour: green done, amber partial, red failed, else neutral. */
export function phaseTone(phase: DeletePhase | null): DeleteTone {
	switch (phase) {
		case 'done':
		case 'restored':
			return 'ok'
		case 'partial':
			return 'warn'
		case 'failed':
			return 'error'
		default:
			return 'neutral'
	}
}

/** The panel's actions in a phase; a paused delete under protected originals can only be cancelled (DELETE-005.33). */
export function phaseActions(phase: DeletePhase | null, moved: number, originalsProtected: boolean): DeleteJobAction[] {
	switch (phase) {
		case 'checking':
		case 'running':
		case 'waiting':
		case 'asking':
			return ['stop', 'hide']
		case 'done':
		case 'stopped':
			return moved > 0 ? ['restore', 'close'] : ['close']
		case 'partial':
			return ['restore', 'retry', 'close']
		case 'failed':
		case 'restored':
			return ['close']
		case 'paused':
			return originalsProtected ? ['cancel'] : ['resume', 'cancel']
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
		case 'done':
		case 'restored':
			return 'done'
		case 'partial':
		case 'stopped':
		case 'failed':
		case 'paused':
		case 'stopping':
			return phase
		default:
			return 'running'
	}
}
