// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditStep } from '../logic/undo.ts'
import type { Job, JobRow, StripJob } from '../shared/jobs.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { PasteResult } from './paste-edit.ts'
import type { PasteContext, TakenBack } from './take-back.ts'

import { computed, ref, shallowRef } from 'vue'
import { editStep } from '../logic/undo.ts'
import { PASTE_JOB_KIND } from '../shared/jobs.ts'
import { n, t } from '../shared/l10n.ts'
import { doneText, failedPictures, failureText, outcomeText, pasteSettingsText, reportText, takenBackText, undoNoteText, undoReportText } from './copy-text.ts'
import { pasteEdit, undoable } from './paste-edit.ts'
import { takeBack } from './take-back.ts'

/** Where a paste job is. */
const PASTE_PHASE = { RUNNING: 'running', STOPPING: 'stopping', DONE: 'done', PARTIAL: 'partial', STOPPED: 'stopped', FAILED: 'failed' } as const
type PastePhase = typeof PASTE_PHASE[keyof typeof PASTE_PHASE]

/** What the job reports to, and the editing it writes through. */
interface PasteJobDeps {
	readonly context: PasteContext
	readonly announce: (text: string) => void
	readonly say: (text: string) => void
}

/** What a selection gives the job: whether a picture may be written, and the cull's undo. */
export interface PasteTarget {
	readonly mayWrite: (picture: Picture<SourceEntry>) => boolean
	readonly note: (step: EditStep) => void
}

/** What was started, for *Try again*. */
interface Run extends PasteTarget {
	readonly clip: EditClip
	readonly total: number
}

/** The job as the strip, the navigation and the grid use it. */
export interface PasteJob extends StripJob {
	readonly job: Job
	/** Whether it runs, so no second one starts. */
	readonly active: Readonly<{ value: boolean }>
	start(pictures: readonly Picture<SourceEntry>[], clip: EditClip, target: PasteTarget): Promise<void>
}

const NOTHING: PasteResult = { written: [], skipped: [], failed: [], tried: [], stopped: false }
const ACTIONS = { STOP: 'stop', HIDE: 'hide', UNDO: 'restore', RETRY: 'retry', CLOSE: 'close' } as const

const answeredCount = (result: PasteResult) => result.written.length + result.skipped.length + failedPictures(result).length

/** How a run ended. */
function endOf(result: PasteResult): PastePhase {
	if (result.stopped) {
		return PASTE_PHASE.STOPPED
	}
	if (result.failed.length === 0) {
		return PASTE_PHASE.DONE
	}
	return result.written.length === 0 ? PASTE_PHASE.FAILED : PASTE_PHASE.PARTIAL
}

/** How the strip and the navigation show each phase. */
const LOOKS = {
	running: { tone: 'running', status: 'running' },
	stopping: { tone: 'running', status: 'stopping' },
	done: { tone: 'ok', status: 'done' },
	partial: { tone: 'warn', status: 'partial' },
	stopped: { tone: 'stopped', status: 'stopped' },
	failed: { tone: 'error', status: 'failed' },
} as const satisfies Record<PastePhase, { readonly tone: StripJob['tone']['value'], readonly status: JobRow['status'] }>

const TITLES: Readonly<Record<PastePhase, (done: number, total: number) => string>> = {
	running: () => t('honeycomb', 'Pasting settings…'),
	stopping: () => t('honeycomb', 'Stopping…'),
	done: () => t('honeycomb', 'Settings pasted'),
	partial: () => t('honeycomb', 'Settings pasted on some photos'),
	stopped: (done, total) => n('honeycomb', 'Stopped: {done} of {count} photo done', 'Stopped: {done} of {count} photos done', total, { done, count: total }),
	failed: () => t('honeycomb', 'Could not paste the settings'),
}

/** An undo of the pasted settings: how far it is, of how many photos. */
interface Undoing {
	readonly answer: TakenBack
	readonly total: number
}

/** The title of an undo. */
function undoTitle(phase: PastePhase, { answer: { taken }, total }: Undoing): string {
	return phase === PASTE_PHASE.RUNNING
		? t('honeycomb', 'Taking the paste back…')
		: phase === PASTE_PHASE.STOPPING
			? TITLES.stopping(taken.length, total)
			: n('honeycomb', 'Took the paste back on {done} of {count} photo', 'Took the paste back on {done} of {count} photos', total, { done: taken.length, count: total })
}

/** Pasting onto a selection as one background job: progress, Stop, a report, *Try again* and one undo step (EDIT-006.12). */
export function usePasteJob({ context, announce, say }: PasteJobDeps): PasteJob {
	const phase = ref<PastePhase | null>(null)
	const result = shallowRef(NOTHING)
	const hidden = ref(false)
	const expanded = ref(false)
	const run = shallowRef<Run | null>(null)
	const undoing = shallowRef<Undoing | null>(null)
	const active = computed(() => phase.value === PASTE_PHASE.RUNNING || phase.value === PASTE_PHASE.STOPPING)
	const total = computed(() => undoing.value?.total ?? run.value?.total ?? 0)
	const done = computed(() => {
		const undo = undoing.value?.answer
		return undo === undefined ? answeredCount(result.value) : undo.taken.length + undo.skipped.length + failedPictures(undo).length
	})
	const title = computed(() => (phase.value === null ? '' : undoing.value === null ? TITLES[phase.value](done.value, total.value) : undoTitle(phase.value, undoing.value)))
	const outcome = computed(() => (undoing.value === null ? outcomeText(result.value) : takenBackText(undoing.value.answer)))
	const detail = computed(() => (active.value ? doneText(done.value, total.value) : outcome.value))
	/** What *Undo* takes back: every written photo, after an undo those it left. */
	const toUndo = computed(() => undoing.value?.answer.left ?? undoable(result.value))
	const isStopped = () => phase.value === PASTE_PHASE.STOPPING

	/** Pastes onto the pictures and adds the answers to `before`, the result they belong to. */
	async function go(pictures: readonly Picture<SourceEntry>[], now: Run, before: PasteResult) {
		run.value = now
		undoing.value = null
		const all = (answer: PasteResult): PasteResult => ({ ...answer, written: [...before.written, ...answer.written], skipped: [...before.skipped, ...answer.skipped] })
		result.value = all(NOTHING)
		phase.value = PASTE_PHASE.RUNNING
		hidden.value = false
		announce(title.value)
		const answer = await pasteEdit(pictures, now.clip, { context, mayWrite: now.mayWrite, tried: before.tried, onAnswer: (next) => (result.value = all(next)), isStopped })
		const reached = new Set([...answer.written, ...answer.skipped, ...answer.failed].map(({ picture }) => picture))
		const isLeft = ({ picture }: { readonly picture: Picture<SourceEntry> }) => !reached.has(picture)
		result.value = { ...all(answer), failed: [...answer.failed, ...before.failed.filter(isLeft)], tried: [...answer.tried, ...before.tried.filter(isLeft)] }
		phase.value = endOf(result.value)
		hidden.value = false
		const changes = undoable({ written: answer.written, tried: answer.tried.filter((each) => !before.tried.includes(each)) })
		if (changes.length > 0) {
			now.note(editStep(changes))
		}
		announce(`${title.value}. ${detail.value}`)
	}

	/** Leaves the strip. */
	function close() {
		if (!active.value) {
			phase.value = null
			result.value = NOTHING
			expanded.value = false
			run.value = null
			undoing.value = null
		}
	}

	/** Takes the paste back as one step, which Undo puts again; reports the photos it left instead of closing. */
	async function undo() {
		const changes = toUndo.value
		undoing.value = { answer: { taken: [], skipped: [], failed: [], left: [] }, total: changes.length }
		phase.value = PASTE_PHASE.RUNNING
		announce(title.value)
		const answer = await takeBack(changes, { context, onAnswer: (next) => (undoing.value = { answer: next, total: changes.length }), isStopped })
		undoing.value = { answer, total: changes.length }
		const count = answer.taken.length
		if (count > 0) {
			run.value?.note(editStep(answer.taken))
		}
		phase.value = isStopped() && answer.left.length > 0 ? PASTE_PHASE.STOPPED : count === 0 && answer.skipped.length === 0 ? PASTE_PHASE.FAILED : PASTE_PHASE.PARTIAL
		hidden.value = false
		if (count === changes.length) {
			say(n('honeycomb', 'Took the paste back on {count} photo', 'Took the paste back on {count} photos', count, { count }))
			close()
		} else {
			announce(`${title.value}. ${detail.value}`)
		}
	}

	const stop = () => {
		if (phase.value === PASTE_PHASE.RUNNING) {
			phase.value = PASTE_PHASE.STOPPING
		}
	}
	const open = () => {
		hidden.value = false
		expanded.value = true
	}

	/** The job's row in the navigation. */
	const row = (): JobRow | null => (phase.value === null ? null : { title: pasteSettingsText(), detail: active.value ? detail.value : `${title.value} · ${detail.value}`, status: LOOKS[phase.value].status, done: done.value, total: total.value, pausable: false })

	return {
		job: { kind: PASTE_JOB_KIND, row, stop, open, dismiss: close },
		active,
		phase: computed(() => phase.value),
		lines: computed<[string, string]>(() => [title.value, detail.value]),
		tone: computed(() => LOOKS[phase.value ?? PASTE_PHASE.RUNNING].tone),
		actions: computed(() => {
			if (phase.value === PASTE_PHASE.RUNNING) {
				return [ACTIONS.STOP, ACTIONS.HIDE]
			}
			if (phase.value === null || phase.value === PASTE_PHASE.STOPPING) {
				return []
			}
			return [
				...(toUndo.value.length > 0 ? [ACTIONS.UNDO] : []),
				...(undoing.value === null && result.value.failed.length > 0 ? [ACTIONS.RETRY] : []),
				ACTIONS.CLOSE,
			]
		}),
		restoreLabel: computed(() => t('honeycomb', 'Undo')),
		panel: computed(() => ({
			title: title.value,
			count: doneText(done.value, total.value),
			moved: active.value ? '' : outcome.value,
			timeLeft: '',
			note: active.value ? '' : undoing.value !== null ? undoNoteText(undoing.value.answer) : phase.value === PASTE_PHASE.PARTIAL ? t('honeycomb', 'Try again pastes only onto the photos that failed.') : '',
			stayed: active.value ? '' : undoing.value === null ? reportText(result.value) : undoReportText(undoing.value.answer),
			folders: [],
			problems: active.value ? [] : (undoing.value?.answer ?? result.value).failed.map(failureText),
		})),
		asking: computed(() => null),
		hidden,
		expanded,
		progress: computed(() => ({ total: total.value, done: done.value })),
		start: async (pictures, clip, target) => {
			if (!active.value) {
				expanded.value = false
				await go(pictures, { ...target, clip, total: pictures.length }, NOTHING)
			}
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
			if (run.value !== null && undoing.value === null && !active.value) {
				await go(failedPictures(result.value), run.value, result.value)
			}
		},
		restore: async () => {
			if (!active.value && toUndo.value.length > 0) {
				await undo()
			}
		},
		close,
		answerPermanent: () => undefined,
	}
}
