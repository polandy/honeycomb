// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditStep } from '../logic/undo.ts'
import type { Job, JobRow, StripJob } from '../shared/jobs.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { EditContext } from './edit-context.ts'
import type { PasteResult } from './paste-edit.ts'

import { computed, ref, shallowRef } from 'vue'
import { editStep } from '../logic/undo.ts'
import { PASTE_JOB_KIND } from '../shared/jobs.ts'
import { n, t } from '../shared/l10n.ts'
import { doneText, failedPictures, failureText, outcomeText, pasteSettingsText, reportText } from './copy-text.ts'
import { pasteEdit } from './paste-edit.ts'

/** Where a paste job is. */
const PASTE_PHASE = { RUNNING: 'running', STOPPING: 'stopping', DONE: 'done', PARTIAL: 'partial', STOPPED: 'stopped', FAILED: 'failed' } as const
type PastePhase = typeof PASTE_PHASE[keyof typeof PASTE_PHASE]

/** What the job reports to, and the editing it writes through. */
interface PasteJobDeps {
	readonly context: Pick<EditContext, 'read' | 'write' | 'edits' | 'effect'>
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

const NOTHING: PasteResult = { written: [], skipped: [], failed: [], stopped: false }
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

/** Pasting onto a selection as one background job: progress, Stop, a report, *Try again* and one undo step (EDIT-006.12). */
export function usePasteJob({ context, announce, say }: PasteJobDeps): PasteJob {
	const phase = ref<PastePhase | null>(null)
	const result = shallowRef(NOTHING)
	const hidden = ref(false)
	const expanded = ref(false)
	const run = shallowRef<Run | null>(null)
	const active = computed(() => phase.value === PASTE_PHASE.RUNNING || phase.value === PASTE_PHASE.STOPPING)
	const total = computed(() => run.value?.total ?? 0)
	const done = computed(() => answeredCount(result.value))
	const title = computed(() => (phase.value === null ? '' : TITLES[phase.value](done.value, total.value)))
	const detail = computed(() => (active.value ? doneText(done.value, total.value) : outcomeText(result.value)))

	/** Pastes onto the pictures and adds the answers to `before`, the result they belong to. */
	async function go(pictures: readonly Picture<SourceEntry>[], now: Run, before: PasteResult) {
		run.value = now
		const all = (answer: PasteResult): PasteResult => ({ ...answer, written: [...before.written, ...answer.written], skipped: [...before.skipped, ...answer.skipped] })
		result.value = all(NOTHING)
		phase.value = PASTE_PHASE.RUNNING
		hidden.value = false
		announce(title.value)
		const answer = await pasteEdit(pictures, now.clip, { context, mayWrite: now.mayWrite, onAnswer: (next) => (result.value = all(next)), isStopped: () => phase.value === PASTE_PHASE.STOPPING })
		const reached = new Set([...answer.written, ...answer.skipped, ...answer.failed].map(({ picture }) => picture))
		result.value = { ...all(answer), failed: [...answer.failed, ...before.failed.filter(({ picture }) => !reached.has(picture))] }
		phase.value = endOf(result.value)
		hidden.value = false
		if (answer.written.length > 0) {
			now.note(editStep(answer.written))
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
		}
	}

	/** Takes every written picture back as one step, which Undo puts again. */
	function takeBack() {
		const { written } = result.value
		const step = editStep(written.map(({ picture, before, after }) => ({ picture, before: after, after: before })))
		run.value?.note(step)
		context.effect(step, false)
		say(n('honeycomb', 'Took the paste back on {count} photo', 'Took the paste back on {count} photos', written.length, { count: written.length }))
		close()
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
				...(result.value.written.length > 0 ? [ACTIONS.UNDO] : []),
				...(result.value.failed.length > 0 ? [ACTIONS.RETRY] : []),
				ACTIONS.CLOSE,
			]
		}),
		restoreLabel: computed(() => t('honeycomb', 'Undo')),
		panel: computed(() => ({
			title: title.value,
			count: doneText(done.value, total.value),
			moved: active.value ? '' : outcomeText(result.value),
			timeLeft: '',
			note: phase.value === PASTE_PHASE.PARTIAL ? t('honeycomb', 'Try again pastes only onto the photos that failed.') : '',
			stayed: active.value ? '' : reportText(result.value),
			folders: [],
			problems: active.value ? [] : result.value.failed.map(failureText),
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
			if (run.value !== null && !active.value) {
				await go(failedPictures(result.value), run.value, result.value)
			}
		},
		restore: async () => takeBack(),
		close,
		answerPermanent: () => undefined,
	}
}
