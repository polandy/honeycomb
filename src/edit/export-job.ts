// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportedFile } from '../api/index.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Job, JobRow, StripJob } from '../shared/jobs.ts'
import type { EditContext } from './edit-context.ts'
import type { ManyResult, RunDeps, RunOptions } from './export-run.ts'
import type { RunPhase } from './run-phase.ts'

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { runCounts } from '../logic/edit/export-many.ts'
import { stoppingText } from '../shared/feedback-text.ts'
import { EXPORT_JOB_KIND } from '../shared/jobs.ts'
import { t } from '../shared/l10n.ts'
import { useLeaveGuard } from '../shared/leave-guard.ts'
import { doneText, skippedText } from './copy-text.ts'
import { copiesDoneText, copiesText, exportedManyText, exportingText, exportRunningText, manyFailedText, manyOutcomeText, noneExportedText, runningText, stoppedManyText, tryAgainText, undoAgainText, undoingText, undoneText } from './export-many-text.ts'
import { runMany } from './export-run.ts'
import { exportText } from './export-text.ts'
import { offersUndo as pageOffersUndo, undoExport } from './export-undo.ts'
import { exportEnd, RUN_ACTIONS, RUN_LOOKS, RUN_PHASE } from './run-phase.ts'

/** What the job reports to and exports with; a test replaces the photo's part, the server and the page. */
interface ExportJobDeps extends Pick<RunDeps, 'loadSource' | 'render' | 'store'> {
	readonly context: RunDeps['context'] & Pick<EditContext, 'exportFolder' | 'open'>
	readonly announce: (text: string) => void
	readonly say: (text: string) => void
	readonly offersUndo?: typeof pageOffersUndo
	readonly undo?: typeof undoExport
	/** Asks before the page is left while the answer is true. */
	readonly guardLeaving?: (isActive: () => boolean) => void
}

/** The grid a run starts from. */
export interface ExportOrigin extends Pick<RunDeps, 'mayWrite'> {
	/** Whether a file in the folder is in the listing on the screen, which then shows the copies. */
	readonly isListed: (folder: string) => boolean
	/** Whether pictures are being selected, which another listing would end. */
	readonly isSelecting: () => boolean
}

/** What was started, for *Try again*. */
interface Run extends ExportOrigin {
	readonly options: RunOptions
}

/** An undo of the copies: how many are gone, those that stayed with the reason, and those it has not reached. */
interface Undoing {
	readonly total: number
	readonly gone: number
	readonly stayed: readonly { readonly file: ExportedFile, readonly text: string }[]
	readonly left: readonly ExportedFile[]
}

/** The job as the strip, the navigation and the grid use it. */
export interface ExportJob extends StripJob {
	readonly job: Job
	/** Whether it runs, so no second one starts. */
	readonly active: Readonly<{ value: boolean }>
	start(pictures: readonly Picture<SourceEntry>[], options: RunOptions, origin: ExportOrigin): Promise<void>
}

const NO_RESULT: ManyResult = { written: [], skipped: [], failed: [], left: [], stopped: false, ended: false }

/** The export of a selection as one background job: progress, Stop, a report, *Try again* and *Undo* (EDIT-008.16). */
export function useExportJob({ context, announce, say, offersUndo = pageOffersUndo, undo = undoExport, guardLeaving = useLeaveGuard, ...seams }: ExportJobDeps): ExportJob {
	const phase = ref<RunPhase | null>(null)
	const result = shallowRef(NO_RESULT)
	const current = ref('')
	const hidden = ref(false)
	const expanded = ref(false)
	const run = shallowRef<Run | null>(null)
	const undoing = shallowRef<Undoing | null>(null)
	/** The folder whose listing on the screen is out of date. */
	const stale = shallowRef<{ readonly folder: string, readonly origin: ExportOrigin } | null>(null)
	let stopRun = new AbortController()

	const active = computed(() => phase.value === RUN_PHASE.RUNNING || phase.value === RUN_PHASE.STOPPING)
	const counts = computed(() => runCounts(result.value))
	const progress = computed(() => (undoing.value === null ? counts.value : { total: undoing.value.total, done: undoing.value.total - undoing.value.left.length }))
	guardLeaving(() => active.value)
	onScopeDispose(() => stopRun.abort())

	// A new listing ends the selection and closes an edit, so it waits for both.
	watch(() => stale.value !== null && !stale.value.origin.isSelecting() && context.open.value === null, (isDue) => {
		if (isDue && stale.value !== null) {
			const { folder, origin } = stale.value
			stale.value = null
			if (origin.isListed(folder)) {
				context.app.reloadFolder()
			}
		}
	})

	const title = computed(() => {
		if (phase.value === null) {
			return ''
		}
		if (phase.value === RUN_PHASE.STOPPING) {
			return stoppingText()
		}
		if (undoing.value !== null) {
			return active.value ? undoingText() : undoneText(undoing.value.gone, undoing.value.total)
		}
		const folder = run.value!.options.folder
		return {
			running: exportingText,
			done: () => exportedManyText(counts.value, folder),
			partial: () => exportedManyText(counts.value, folder),
			stopped: () => stoppedManyText(counts.value, folder),
			failed: noneExportedText,
		}[phase.value]()
	})
	const countText = computed(() => (undoing.value === null ? doneText : copiesDoneText)(progress.value.done, progress.value.total))
	const outcome = computed(() => (undoing.value === null ? manyOutcomeText(result.value.written.length, result.value.skipped.length, result.value.failed.length, result.value.left.length) : countText.value))
	const detail = computed(() => (!active.value ? outcome.value : undoing.value === null ? runningText(counts.value, current.value) : countText.value))
	/** What *Undo* moves to the trash bin: every copy, after an undo those that stayed. */
	const toUndo = computed(() => (!offersUndo() ? [] : undoing.value === null ? result.value.written : [...undoing.value.stayed.map(({ file }) => file), ...undoing.value.left]))
	/** The photos without a copy. */
	const toRetry = computed(() => (undoing.value === null ? [...result.value.failed.map(({ picture }) => picture), ...result.value.left] : []))
	const note = computed(() => (active.value ? '' : undoing.value !== null ? undoAgainText() : toRetry.value.length > 0 ? tryAgainText(result.value.ended, result.value.left.length) : ''))

	/** Starts a phase of work in the strip. */
	function begin() {
		stopRun = new AbortController()
		phase.value = RUN_PHASE.RUNNING
		hidden.value = false
		announce(title.value)
	}

	/** Shows how the work ended. */
	function end(as: RunPhase) {
		phase.value = as
		hidden.value = false
		announce(`${title.value}. ${detail.value}`)
	}

	/** Exports the pictures and adds what it did to `before`. */
	async function go(pictures: readonly Picture<SourceEntry>[], now: Run, before: ManyResult) {
		const { folder } = now.options
		run.value = now
		undoing.value = null
		result.value = before
		begin()
		result.value = await runMany(pictures, now.options, {
			...seams,
			context,
			mayWrite: now.mayWrite,
			before,
			signal: stopRun.signal,
			onStart: ({ baseName }) => (current.value = baseName),
			onAnswer: (answer) => {
				if (answer.written.length > before.written.length) {
					context.exportFolder.remember(folder)
				}
				result.value = answer
			},
		})
		end(exportEnd(counts.value, result.value.stopped))
		if (result.value.written.length > before.written.length) {
			stale.value = { folder, origin: now }
		}
	}

	/** Leaves the strip. */
	function close() {
		if (!active.value) {
			phase.value = null
			result.value = NO_RESULT
			expanded.value = false
			run.value = null
			undoing.value = null
		}
	}

	/** Moves the copies to the trash bin, one at a time, and reports those that stayed instead of closing. */
	async function takeBack(files: readonly ExportedFile[], { options: { folder }, ...origin }: Run) {
		let answer: Undoing = { total: files.length, gone: 0, stayed: [], left: files }
		undoing.value = answer
		begin()
		for (const [index, file] of files.entries()) {
			if (stopRun.signal.aborted) {
				break
			}
			const { isGone, text } = await undo(file)
			answer = { ...answer, left: files.slice(index + 1), ...(isGone ? { gone: answer.gone + 1 } : { stayed: [...answer.stayed, { file, text }] }) }
			undoing.value = answer
		}
		if (answer.gone > 0) {
			stale.value = { folder, origin }
		}
		if (answer.gone === answer.total) {
			phase.value = RUN_PHASE.DONE
			say(title.value)
			close()
		} else {
			end(answer.left.length > 0 ? RUN_PHASE.STOPPED : answer.gone === 0 ? RUN_PHASE.FAILED : RUN_PHASE.PARTIAL)
		}
	}

	const stop = () => {
		if (phase.value === RUN_PHASE.RUNNING) {
			phase.value = RUN_PHASE.STOPPING
			stopRun.abort()
		}
	}
	const open = () => {
		hidden.value = false
		expanded.value = true
	}

	/** The job's row in the navigation. */
	const row = (): JobRow | null => (phase.value === null ? null : { title: exportText(), detail: active.value ? detail.value : `${title.value} · ${detail.value}`, status: RUN_LOOKS[phase.value].status, done: progress.value.done, total: progress.value.total, pausable: false })

	return {
		job: { kind: EXPORT_JOB_KIND, row, stop, open, dismiss: close },
		active,
		phase: computed(() => phase.value),
		lines: computed<[string, string]>(() => [title.value, detail.value]),
		tone: computed(() => RUN_LOOKS[phase.value ?? RUN_PHASE.RUNNING].tone),
		actions: computed(() => {
			if (phase.value === RUN_PHASE.RUNNING) {
				return [RUN_ACTIONS.STOP, RUN_ACTIONS.HIDE]
			}
			if (phase.value === null || phase.value === RUN_PHASE.STOPPING) {
				return []
			}
			return [
				...(toUndo.value.length > 0 ? [RUN_ACTIONS.UNDO] : []),
				...(toRetry.value.length > 0 ? [RUN_ACTIONS.RETRY] : []),
				RUN_ACTIONS.CLOSE,
			]
		}),
		restoreLabel: computed(() => t('honeycomb', 'Undo')),
		panel: computed(() => ({
			title: title.value,
			count: countText.value,
			moved: !active.value ? outcome.value : undoing.value === null ? current.value : '',
			timeLeft: '',
			note: note.value,
			stayed: active.value || undoing.value !== null ? '' : [copiesText(result.value.written.map(({ name }) => name)), skippedText(result.value.skipped)].filter((text) => text !== '').join(' '),
			folders: [],
			problems: active.value ? [] : undoing.value === null ? result.value.failed.map(({ picture, reason }) => manyFailedText(picture.baseName, reason)) : undoing.value.stayed.map(({ text }) => text),
		})),
		asking: computed(() => null),
		hidden,
		expanded,
		progress,
		start: async (pictures, options, origin) => {
			if (active.value) {
				say(exportRunningText())
				return
			}
			expanded.value = false
			await go(pictures, { ...origin, options }, NO_RESULT)
		},
		stop,
		open,
		hide: () => {
			hidden.value = true
			expanded.value = false
		},
		collapse: () => {
			expanded.value = false
		},
		retry: async () => {
			if (run.value !== null && !active.value && toRetry.value.length > 0) {
				await go(toRetry.value, run.value, result.value)
			}
		},
		restore: async () => {
			if (run.value !== null && !active.value && toUndo.value.length > 0) {
				await takeBack(toUndo.value, run.value)
			}
		},
		close,
		answerPermanent: () => undefined,
	}
}
