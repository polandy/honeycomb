// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobStatus } from './feedback.ts'

import { computed, shallowRef } from 'vue'
import { isRunEnd } from './feedback.ts'

/** The kinds of background job; at most one job of each kind runs (APP-001.34). */
export type JobKind = 'similarity' | 'orphaned-sidecars' | 'duplicates' | 'duplicates-cleanup' | 'move' | 'trash' | 'immich-copy' | 'selection-folders-scan' | 'selection-folders-tag' | 'selection-folders-trash' | 'selection-folders-move' | 'copy'

/** The kind of the copy job (MOVE-006). */
export const COPY_JOB_KIND = 'copy' satisfies JobKind

/** What the navigation shows of a job: its title, where it is, items done of total and a detail. */
export interface JobRow {
	readonly title: string
	readonly status: JobStatus
	readonly done: number
	/** The total, or null while it is not known yet (an indeterminate bar). */
	readonly total: number | null
	readonly detail: string
	/** False when the job cannot pause, so its row offers no Pause. */
	readonly pausable?: boolean
}

/** A background job: its row, null before it starts, and the actions the navigation hands it. */
export interface Job {
	readonly kind: JobKind
	readonly row: () => JobRow | null
	readonly pause?: () => void
	readonly resume?: () => void
	readonly stop: () => void
	/** Shows the job's result, where it has no page of its own. */
	readonly open?: () => void
	readonly dismiss: () => void
}

/** A row of the navigation's job list, with the kind of its job. */
export type KindedJobRow = JobRow & { readonly kind: JobKind, readonly pausable: boolean }

/** Whether a job status is an end, so the job may be dismissed. */
export function isJobEnd(status: JobStatus): boolean {
	return status !== 'pausing' && status !== 'paused' && isRunEnd(status)
}

/** The background jobs of the app shell: one per kind, listed while started, kept until dismissed once ended (APP-001.34). */
export function useJobs() {
	const jobs = shallowRef<readonly Job[]>([])

	const rows = computed<KindedJobRow[]>(() => jobs.value.flatMap((job) => {
		const row = job.row()
		return row === null ? [] : [{ kind: job.kind, pausable: job.pause !== undefined, ...row }]
	}))
	const running = computed(() => rows.value.filter((row) => !isJobEnd(row.status)).length)

	/** The job of `kind`, if one is registered. */
	const jobOf = (kind: JobKind) => jobs.value.find((job) => job.kind === kind)

	/** Adds a job; a second job of the same kind is a programming error. */
	function register(job: Job) {
		if (jobOf(job.kind) !== undefined) {
			throw new Error(`A job of the kind ${job.kind} is already registered`)
		}
		jobs.value = [...jobs.value, job]
	}

	/** Dismisses the job of `kind` once it ended; a running job stays. */
	function dismiss(kind: JobKind) {
		const row = rows.value.find((each) => each.kind === kind)
		if (row !== undefined && isJobEnd(row.status)) {
			jobOf(kind)!.dismiss()
		}
	}

	return {
		rows,
		running,
		register,
		pause: (kind: JobKind) => jobOf(kind)?.pause?.(),
		resume: (kind: JobKind) => jobOf(kind)?.resume?.(),
		stop: (kind: JobKind) => jobOf(kind)?.stop(),
		/** Whether the job of `kind` can pause. */
		canPause: (kind: JobKind) => jobOf(kind)?.pause !== undefined,
		/** Shows the result of a job that has no page of its own; false when it has none. */
		open: (kind: JobKind) => {
			const show = jobOf(kind)?.open
			show?.()
			return show !== undefined
		},
		dismiss,
	}
}

/** The background jobs of the app shell. */
export type Jobs = ReturnType<typeof useJobs>
