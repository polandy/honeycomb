// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComputedRef } from 'vue'
import type { RunEnd, RunState } from '../shared/feedback.ts'
import type { SelectionFolders } from './register.ts'
import type { StepRun } from './tag-actions.ts'

import { computed } from 'vue'
import { jobStatusText } from '../shared/feedback-text.ts'
import { isRunEnd, JOB_STATUS } from '../shared/feedback.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { moveEndText, moveFailedText, moveJobTitle, moveProgressText, moveReasonText, tryMoveAgainText } from './selection-folders-move-text.ts'
import { brokenText } from './selection-folders-scan-text.ts'
import { allStepsDoneText, nextMoveText, nextTrashText, noPhotosToTagText, nothingToTrashText, scanEndText } from './selection-folders-step-text.ts'
import { tagBrokenText } from './selection-folders-tag-run-text.ts'
import { keptReasonText, progressText, reloadFolderText, resumeText, scanAgainText, scanJobTitle, step2LockedText, tagEndText, tagFailedText, tagFailureText, tagJobTitle, tagProgressText, tagsWrittenText, trashEndText, trashFailedText, trashJobTitle, trashProgressText, trashUnansweredText, tryFailedAgainText, untagFailedText, untagJobTitle } from './selection-folders-text.ts'
import { IDLE, STEP_RUN } from './tag-actions.ts'
import { canRetry } from './tag-run.ts'

const ACTION_FAILED = 'An action of the selection-folder footer failed.'

/** What a user can do about a run that ended. */
export interface RunAction {
	readonly label: string
	readonly run: () => void
}

/** A photo a run left behind, and why. */
export interface LeftPhoto {
	readonly path: string
	readonly reason: string
}

/** The run the footer shows: the one going on, else the last one the user started. */
export interface FooterRun {
	readonly kind: StepRun
	/** The accessible name of its bar. */
	readonly label: string
	readonly state: RunState
	/** It waits for *Resume*, so nothing moves. */
	readonly paused: boolean
	readonly done: number
	readonly total: number
	readonly text: string
	readonly stop: () => void
	readonly left: readonly LeftPhoto[]
	readonly actions: readonly RunAction[]
	/** The one action offered in the footer itself, where there is no list to open; in a pause it takes the place of *Stop*. */
	readonly direct: RunAction | null
}

/** What the steps have to do, for the line that names the next one. */
export interface StepCounts {
	readonly locked: boolean
	readonly tag: number
	readonly trash: number
	readonly move: number
	/** The folders done with step 2 that had no copy to trash. */
	readonly nothingToTrash: number
	/** The admin protects the originals: steps 2 and 3 are off (SELFOLDERS-001.7). */
	readonly originalsProtected: boolean
}

/** The next step in one line, empty where the admin switched it off (SELFOLDERS-004.14). */
export function nextStepText(counts: StepCounts): string {
	if (counts.locked) {
		return counts.tag === 0 ? noPhotosToTagText() : counts.originalsProtected ? '' : step2LockedText()
	}
	if (counts.originalsProtected) {
		return counts.trash === 0 && counts.nothingToTrash > 0 ? nothingToTrashText(counts.nothingToTrash) : ''
	}
	if (counts.trash > 0) {
		return nextTrashText(counts.trash)
	}
	if (counts.move > 0) {
		return nextMoveText(counts.move)
	}
	return counts.nothingToTrash > 0 ? nothingToTrashText(counts.nothingToTrash) : allStepsDoneText()
}

/** The end of a job as the text functions take it; null while it runs or once it failed. */
const goodEnd = (state: RunState) => (state === JOB_STATUS.DONE || state === JOB_STATUS.PARTIAL || state === JOB_STATUS.STOPPED ? state : null)

/** The run the sticky footer shows, with its line, its *Stop* and what it left behind (SELFOLDERS-004.14). */
export function useFooterRun(module: SelectionFolders): ComputedRef<FooterRun | null> {
	const { scan, tagging, trashing, moving } = module

	const scanAgain: RunAction = { label: scanAgainText(), run: module.scanAgain }

	/** The scan as the footer shows it. */
	function scanRun(): FooterRun | null {
		const status = scan.status.value
		if (status === IDLE) {
			return null
		}
		const paused = status === JOB_STATUS.PAUSING || status === JOB_STATUS.PAUSED
		const state = paused ? JOB_STATUS.RUNNING : status
		const at = scan.place.value
		const copies = scan.scan.value?.copies ?? 0
		const endText = (end: RunEnd) => (scan.broken.value === null ? scanEndText(end, copies) : brokenText(scan.broken.value, scan.scan.value?.passes.match.done ?? 0, copies))
		const text = paused ? jobStatusText(status) : isRunEnd(state) ? endText(state) : at === null ? '' : progressText(at.pass, at.done, at.total, at.level)
		return { kind: STEP_RUN.SCAN, label: scanJobTitle(), state, paused: status === JOB_STATUS.PAUSED, done: at?.done ?? 0, total: at?.total ?? 0, text, stop: scan.stop, left: [], actions: [], direct: null }
	}

	/** The tagging or tag removal as the footer shows it. */
	function tagRun(): FooterRun | null {
		const status = tagging.status.value
		if (status === IDLE) {
			return null
		}
		const pausing = status === JOB_STATUS.PAUSING || status === JOB_STATUS.PAUSED
		const state = pausing ? JOB_STATUS.RUNNING : status
		const broken = tagging.broken.value
		const mode = tagging.mode.value
		const { done, total } = tagging.place.value ?? { done: 0, total: 0 }
		const failed = tagging.report.value?.failed ?? []
		const end = goodEnd(state)
		const failedText = () => (broken !== null ? tagBrokenText(broken, mode, done, total) : mode === STEP_RUN.TAG ? tagFailedText() : untagFailedText())
		const text = pausing
			? jobStatusText(status)
			: end !== null
				? tagEndText(mode, end, tagging.report.value?.done ?? 0, total, failed.length)
				: state === JOB_STATUS.FAILED ? failedText() : tagProgressText(mode, done, total)
		const direct = status === JOB_STATUS.PAUSED || broken !== null ? { label: resumeText(), run: () => fireAndLog(tagging.resume(), ACTION_FAILED) } : null
		const actions = [
			...(tagging.retryable.value ? [{ label: tryFailedAgainText(), run: () => fireAndLog(module.retryTags(), ACTION_FAILED) }] : []),
			...(failed.some((failure) => !canRetry(failure)) ? [scanAgain] : []),
		]
		return { kind: STEP_RUN.TAG, label: mode === STEP_RUN.TAG ? tagJobTitle() : untagJobTitle(), state, paused: status === JOB_STATUS.PAUSED, done, total, text, stop: tagging.stop, left: failed.map(({ path, reason }) => ({ path, reason: tagFailureText(reason) })), actions, direct }
	}

	/** Step 2 as the footer shows it. */
	function trashRun(): FooterRun | null {
		const state = trashing.status.value
		if (state === IDLE) {
			return null
		}
		const { done, total } = trashing.place.value ?? { done: 0, total: 0 }
		const report = trashing.report.value
		const kept = report?.kept ?? []
		const end = goodEnd(state)
		const unanswered = trashing.unanswered.value
		const text = unanswered
			? trashUnansweredText()
			: end !== null
				? trashEndText(end, report?.moved ?? 0, total, report?.freed ?? 0, kept.map((one) => one.reason))
				: state === JOB_STATUS.FAILED ? trashFailedText() : trashProgressText(done, total)
		const direct = unanswered ? { label: reloadFolderText(), run: () => fireAndLog(module.reload(), ACTION_FAILED) } : null
		return { kind: STEP_RUN.TRASH, label: trashJobTitle(), state, paused: false, done, total, text, stop: trashing.stop, left: kept.map(({ path, reason }) => ({ path, reason: keptReasonText(reason) })), actions: direct === null ? [scanAgain] : [direct], direct }
	}

	/** Step 3 as the footer shows it. */
	function moveRun(): FooterRun | null {
		const state = moving.status.value
		if (state === IDLE) {
			return null
		}
		const { done, total } = moving.place.value ?? { done: 0, total: 0 }
		const report = moving.report.value
		const kept = report?.kept ?? []
		const end = goodEnd(state)
		const unanswered = moving.unanswered.value
		const text = unanswered
			? trashUnansweredText()
			: end !== null
				? moveEndText(end, report?.moved ?? 0, total)
				: state === JOB_STATUS.FAILED ? moveFailedText() : moveProgressText(done, total)
		const direct = unanswered ? scanAgain : null
		return { kind: STEP_RUN.MOVE, label: moveJobTitle(), state, paused: false, done, total, text, stop: moving.stop, left: kept.map(({ path, reason }) => ({ path, reason: moveReasonText(reason) })), actions: direct === null ? [{ label: tryMoveAgainText(), run: () => fireAndLog(module.retryMove(), ACTION_FAILED) }] : [direct], direct }
	}

	const runs: Readonly<Record<StepRun, () => FooterRun | null>> = { scan: scanRun, tag: tagRun, trash: trashRun, move: moveRun }

	return computed(() => {
		const all = Object.values(runs).map((read) => read())
		const going = all.find((run) => run !== null && !isRunEnd(run.state))
		const last = module.lastRun.value
		return going ?? (last === null ? null : runs[last]())
	})
}

/** The line of the footer after a reload, when no run was started yet: the tags an earlier run wrote. */
export const restingText = (written: number): string => (written > 0 ? tagsWrittenText(written) : '')
