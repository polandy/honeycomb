// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Picture } from '../logic/pairing.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { TrashBatch, TrashReport } from '../logic/trash-report.ts'
import type { JobStatus, RunEnd } from '../shared/feedback.ts'
import type { Jobs } from '../shared/jobs.ts'

import { computed, ref, shallowRef } from 'vue'
import { STALL_MS } from '../shared/feedback.ts'
import { t } from '../shared/l10n.ts'
import { askStop, begin, finishRun, startRun, stopRequested, trashAnswered } from './trash-run.ts'

/** What the run reads from its surroundings. */
export interface TrashRunContext {
	readonly now: () => number
	readonly schedule: Schedule
	readonly jobs?: Pick<Jobs, 'register'> | undefined
}

/** The photos of a batch that moved whole, as the run view names them. */
function movedNames(batch: TrashBatch, report: TrashReport): string[] {
	const gone = new Set([...report.trashed, ...report.deleted].map((file) => file.entry))
	return batch
		.filter((files) => files.some((file) => file.role !== 'sidecar') && files.every((file) => file.role === 'sidecar' || gone.has(file.entry)))
		.map((files) => files[0]!.picture.baseName)
}

/** The run of one trash: its state, the marks on the grid, the stall note and the background job (DELETE-002.42–47). */
export function useTrashRun(context: TrashRunContext, stop: () => void) {
	const run = shallowRef<ReturnType<typeof startRun> | null>(null)
	const stalled = ref(false)
	const marks = shallowRef<ReadonlyMap<Picture<SourceEntry>, TrashMark>>(new Map())
	const background = ref(false)
	const inJob = ref(false)
	let queue: Picture<ListingEntry>[] = []
	const current = shallowRef<Picture<SourceEntry> | null>(null)
	let cancelStall = () => {}

	const going = computed(() => run.value !== null && ['preparing', 'counting', 'stopping'].includes(run.value.phase))
	const visible = computed(() => going.value && !background.value)

	/** Arms the note that says the run is still working, until the next answer. */
	function armStall() {
		cancelStall()
		stalled.value = false
		cancelStall = context.schedule(() => (stalled.value = true), STALL_MS)
	}

	/** Shows the run in the frame of the press, with nothing counted. */
	function start(total: number) {
		run.value = startRun(total, context.now())
		inJob.value = false
		background.value = false
		marks.value = new Map()
		armStall()
	}

	/** The check passed: counts the pictures that did, and dims them until each is answered. */
	function prepared(batch: TrashBatch) {
		run.value = begin(run.value!, batch.length)
		queue = [...new Set(batch.map((files) => files[0]!.picture))]
		marks.value = new Map(queue.map((picture) => [picture, 'pending'] as const))
		current.value = queue[0] ?? null
	}

	/** One request was answered: counts it, undims its photos and marks those whose files failed. */
	function answered(batch: TrashBatch, report: TrashReport, replaced: ReadonlyMap<Picture<ListingEntry>, Picture<ListingEntry> | null>) {
		const next = new Map(marks.value)
		const pictures = new Set(batch.map((files) => files[0]!.picture))
		pictures.forEach((picture) => next.delete(picture))
		new Set(report.failed.map(({ file }) => file.picture)).forEach((picture) => next.set(replaced.get(picture) ?? picture, 'failed'))
		marks.value = next
		queue = queue.filter((picture) => !pictures.has(picture))
		current.value = queue[0] ?? null
		run.value = trashAnswered(run.value!, {
			photos: batch.length,
			files: report.trashed.length + report.deleted.length,
			bytes: report.bytes,
			names: movedNames(batch, report),
			next: queue[0]?.baseName ?? null,
		}, context.now())
		armStall()
	}

	/** Ends the run; the marks of failed photos stay, and a backgrounded run keeps its report hidden, while a report is open. */
	function finish(end: RunEnd, reported: boolean) {
		cancelStall()
		stalled.value = false
		run.value = finishRun(run.value!, end, context.now())
		current.value = null
		marks.value = reported ? new Map([...marks.value].filter(([, mark]) => mark === 'failed')) : new Map()
		background.value = background.value && reported
	}

	/** Forgets the run and its marks: the report closed, or the job was dismissed. */
	function clear() {
		cancelStall()
		run.value = null
		current.value = null
		marks.value = new Map()
		background.value = false
		inJob.value = false
		stalled.value = false
	}

	/** Asks the run to stop after the requests in flight. */
	function requestStop() {
		if (run.value !== null) {
			run.value = askStop(run.value)
		}
	}

	/** Closes the dialog and lets the run go on as the job *Moving to trash*. */
	function keepWorking() {
		if (going.value) {
			background.value = true
			inJob.value = true
		}
	}

	const status = (phase: NonNullable<typeof run.value>['phase']): JobStatus => (phase === 'preparing' || phase === 'counting' ? 'running' : phase)

	context.jobs?.register({
		kind: 'trash',
		row: () => (inJob.value && run.value !== null
			? { title: t('honeycomb', 'Moving to trash'), status: status(run.value.phase), done: run.value.done, total: run.value.total, detail: '' }
			: null),
		stop,
		dismiss: clear,
	})

	return {
		run,
		stalled,
		visible,
		background,
		going,
		markOf: (picture: Picture<SourceEntry>): TrashMark | null => (picture === current.value ? 'current' : marks.value.get(picture) ?? null),
		start,
		prepared,
		answered,
		finish,
		clear,
		requestStop,
		stopRequested: () => run.value !== null && stopRequested(run.value),
		keepWorking,
		showRun: () => {
			background.value = false
		},
	}
}
