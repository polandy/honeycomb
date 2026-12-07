// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { RunEnd, RunState } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'

import { computed, ref, shallowRef } from 'vue'
import { stoppingBatchText } from '../shared/feedback-text.ts'
import { t } from '../shared/l10n.ts'
import { movingText } from './move-text.ts'

type Pictures = ReadonlySet<Picture<ListingEntry>>

/** How a run ended while it was a job: its end, the line it says and how far it got. */
interface EndedRow {
	readonly state: RunEnd
	readonly detail: string
}

/** The run of a move: where it is, its counts, the pictures in flight, Stop and the job row of a run sent to the background (MOVE-004.37–.41). */
export function useMoveRun(actions: { readonly open: () => void }) {
	const state = ref<RunState | null>(null)
	const progress = shallowRef<SendProgress | null>(null)
	const inFlight = shallowRef<Pictures>(new Set())
	const background = ref(false)
	const ended = shallowRef<EndedRow | null>(null)
	const folder = ref('')
	let counts: SendProgress = { done: 0, total: 0 }
	let stopPressed = false

	/** The line of the footer and the job row while the run goes on. */
	const text = computed(() => {
		if (state.value === 'stopping') {
			return stoppingBatchText()
		}
		return progress.value === null ? '' : movingText(progress.value.done, progress.value.total, folder.value)
	})

	/** Starts the run in the same frame: 0 of the total, the pictures in flight. */
	function begin(pictures: Pictures, total: number, to: string, inBackground = false) {
		state.value = 'running'
		stopPressed = false
		folder.value = to
		counts = { done: 0, total }
		progress.value = counts
		inFlight.value = pictures
		background.value = inBackground
		ended.value = null
	}

	/** Counts the pictures answered so far. */
	function tick(done: number) {
		counts = { done, total: counts.total }
		progress.value = counts
	}

	/** Asks the run to stop after the request in flight. */
	function stop() {
		if (state.value === 'running') {
			state.value = 'stopping'
			stopPressed = true
		}
	}

	/** Keeps the end as a job row if the run went on in the background. */
	function end(how: RunEnd, detail: string) {
		if (background.value) {
			ended.value = { state: how, detail }
		}
	}

	/** Leaves the run; a background run that ended stays a row until dismissed. */
	function clear() {
		state.value = null
		progress.value = null
		inFlight.value = new Set()
		background.value = ended.value !== null
	}

	const job: Job = {
		kind: 'move',
		row: (): JobRow | null => {
			if (state.value !== null && background.value) {
				return { title: t('honeycomb', 'Moving photos'), status: state.value, done: counts.done, total: counts.total, detail: text.value }
			}
			return ended.value === null ? null : { title: t('honeycomb', 'Moving photos'), status: ended.value.state, done: counts.done, total: counts.total, detail: ended.value.detail }
		},
		stop,
		open: actions.open,
		dismiss: () => {
			ended.value = null
			background.value = false
		},
	}

	return {
		state,
		progress,
		inFlight,
		background,
		text,
		job,
		total: () => counts.total,
		/** Whether Stop was pressed during this run. */
		stopped: () => stopPressed,
		begin,
		tick,
		stop,
		end,
		clear,
	}
}
