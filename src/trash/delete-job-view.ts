// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Ref } from 'vue'
import type { DeleteQueue, QueueEnd, QueueProgress } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { UnkeptName } from './delete-job-panel.ts'
import type { DeleteJobAction } from './delete-job-phase.ts'
import type { StripFacts } from './delete-job-text.ts'

import { computed } from 'vue'
import { PICTURE_STATE, queueProgress, remainingMs, soleCause } from '../logic/delete-queue.ts'
import { deletePanel, stayedLines } from './delete-job-panel.ts'
import { phaseActions, phaseOf, phaseTone } from './delete-job-phase.ts'
import { restoreLabelText, stripLines, timeLeftText } from './delete-job-text.ts'

/** The photos answered before the time left is told (DELETE-005.24). */
const TIME_LEFT_AFTER = 30

/** How the run ended, and the server's reason when it could not go on. */
export interface Outcome {
	readonly end: QueueEnd
	readonly protectedEnd: boolean
}

const EMPTY_PROGRESS: QueueProgress = { total: 0, done: 0, moved: 0, restorable: 0, heldBack: 0, deletedFiles: 0, skipped: 0, unkept: 0, failed: 0, files: 0, bytes: 0, folders: [] }

/** The state of the delete job its strip and panel show. */
export interface DeleteJobState {
	readonly queue: Readonly<Ref<DeleteQueue | null>>
	readonly outcome: Readonly<Ref<Outcome | null>>
	readonly asking: Readonly<Ref<readonly UnkeptName[] | null>>
	readonly restoring: Readonly<Ref<SendProgress | null>>
	readonly restored: Readonly<Ref<number | null>>
	readonly stalled: Readonly<Ref<boolean>>
	readonly problems: () => readonly string[]
	readonly fileName: (fileId: PictureId) => string | null
}

/** What the strip and the panel show of the delete job: phase, counts, lines and actions (DELETE-005.24). */
export function useDeleteJobView(state: DeleteJobState) {
	const { queue, outcome, restoring, restored, stalled } = state
	const progress = computed(() => (queue.value === null ? EMPTY_PROGRESS : queueProgress(queue.value)))
	const phase = computed(() => (queue.value === null
		? null
		: phaseOf({
				restoring: restoring.value !== null,
				restored: restored.value !== null,
				asking: state.asking.value !== null,
				end: outcome.value?.end ?? null,
				stopping: queue.value.stopping,
				done: progress.value.done,
			})))
	const timeLeft = computed(() => timeLeftText(queue.value === null ? null : remainingMs(queue.value, TIME_LEFT_AFTER)))
	const facts = computed<StripFacts>(() => ({
		folder: queue.value?.entries.find(({ state }) => state === PICTURE_STATE.queued)?.picture.folder ?? '',
		timeLeft: timeLeft.value,
		protectedEnd: outcome.value?.protectedEnd ?? false,
		restoreDone: restoring.value?.done ?? 0,
		restored: restored.value ?? 0,
		mixed: queue.value?.entries.some(({ picture }) => picture.keep !== undefined || picture.flag !== undefined) ?? false,
		stalled: stalled.value,
		cause: soleCause(queue.value),
	}))
	const lines = computed<[string, string]>(() => (phase.value === null ? ['', ''] : stripLines(phase.value, progress.value, facts.value)))
	const tone = computed(() => phaseTone(phase.value))
	const actions = computed<DeleteJobAction[]>(() => phaseActions(phase.value, progress.value.restorable, facts.value.protectedEnd ? 0 : progress.value.failed))
	const restoreLabel = computed(() => restoreLabelText(progress.value.restorable))
	const panel = computed(() => deletePanel(phase.value, progress.value, outcome.value !== null, timeLeft.value, facts.value, state.problems(), outcome.value === null || queue.value === null ? [] : stayedLines(queue.value, state.fileName)))

	return { progress, phase, facts, lines, tone, actions, restoreLabel, panel }
}
