// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InterruptedScan, OrphanedSidecar, OrphanedSidecarPage, OrphanedSidecarReport, OrphanedTrashJob } from '../logic/orphaned-sidecars.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'

import { computed, ref, shallowRef } from 'vue'
import { groupByFolder, jobEnded, jobOutcome, parseInterruptedScan, withUnsentSidecars } from '../logic/orphaned-sidecars.ts'
import { readStored, removeStored, writeStored } from '../shared/browser-storage.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { startInParts } from './start-in-parts.ts'

/** The storage key of the record of a going scan (XMP-009.22). */
export const ORPHANED_SCAN_KEY = 'honeycomb.orphaned-sidecars.scan'

/** Seconds the page waits before asking again when a run request moved nothing, as while the cron job holds the job, or after a failed request. */
export const JOB_POLL_SECONDS = 5

/** What the run needs from the server and a wait: the scan, and the server job of the move (XMP-009.25). */
export interface OrphanedSidecarApi {
	readonly scan: (path: string, cursor: string) => Promise<OrphanedSidecarPage>
	readonly startJob: (path: string, sidecars: readonly OrphanedSidecar[]) => Promise<OrphanedTrashJob | null>
	readonly addJob: (path: string, sidecars: readonly OrphanedSidecar[]) => Promise<OrphanedTrashJob | null>
	readonly runJob: () => Promise<OrphanedTrashJob | null>
	readonly jobStatus: () => Promise<OrphanedTrashJob | null>
	readonly stopJob: () => Promise<OrphanedTrashJob | null>
	readonly dismissJob: () => Promise<void>
	readonly wait: (seconds: number) => Promise<void>
}

/** The api and the browser's storage, which keeps the position of a going scan. */
export interface OrphanedSidecarSeams extends OrphanedSidecarApi {
	readonly storage: BrowserStorage
}

/** Where the run stands: nothing going, or the status of its job. */
export type OrphanedSidecarStatus = 'idle' | JobStatus

/** What the scan has found so far, and the folder it looks at. */
export interface ScanProgress {
	readonly found: number
	readonly size: number
	readonly folders: number
	readonly current: string
}

/** The requests of the move: sidecars to move, requests answered, and how the answers split. */
export interface TrashProgress {
	readonly total: number
	readonly answered: number
	readonly trashed: number
	readonly skipped: number
}

const NO_SCAN: ScanProgress = { found: 0, size: 0, folders: 0, current: '' }
const NO_TRASH: TrashProgress = { total: 0, answered: 0, trashed: 0, skipped: 0 }

/** The scan for orphaned sidecars, then the move of its list to the trash bin, as one background job (XMP-009, APP-001.34). */
export function useOrphanedSidecars(seams: OrphanedSidecarSeams) {
	const status = ref<OrphanedSidecarStatus>('idle')
	const phase = ref<'scan' | 'trash'>('scan')
	const found = shallowRef<readonly OrphanedSidecar[]>([])
	const scanProgress = shallowRef<ScanProgress>(NO_SCAN)
	const trashProgress = shallowRef<TrashProgress>(NO_TRASH)
	const report = shallowRef<OrphanedSidecarReport | null>(null)
	const freed = ref(0)
	const noAnswer = ref(false)
	const retriable = shallowRef<readonly OrphanedSidecar[]>([])
	const interrupted = shallowRef<InterruptedScan | null>(parseInterruptedScan(readStored(seams.storage, ORPHANED_SCAN_KEY)))
	let scannedPath = ''
	let jobPath = ''
	/** The sidecars of the start's parts that never reached the server (XMP-009.25). */
	let unsent: readonly OrphanedSidecar[] = []
	const detached = ref(false)
	let stopRequested = false
	let pauseRequested = false
	let releasePause: (() => void) | null = null

	const locked = computed(() => ['running', 'pausing', 'paused', 'stopping'].includes(status.value))

	/** Goes back to nothing listed; a going run stays. */
	function drop() {
		if (locked.value) {
			return
		}
		status.value = 'idle'
		found.value = []
		scanProgress.value = NO_SCAN
		trashProgress.value = NO_TRASH
		report.value = null
		freed.value = 0
		noAnswer.value = false
		retriable.value = []
		detached.value = false
	}

	/** Lists every orphaned sidecar below `path`, page after page, from `cursor` on with `before` already found (XMP-009.11). */
	async function scanFrom(path: string, cursor: string | null, before: readonly OrphanedSidecar[]) {
		drop()
		stopRequested = false
		pauseRequested = false
		phase.value = 'scan'
		status.value = 'running'
		interrupted.value = null
		scannedPath = path
		let sidecars = [...before]
		let at = cursor ?? ''
		const progress = (current: string) => {
			scanProgress.value = { found: sidecars.length, size: sidecars.reduce((sum, each) => sum + each.size, 0), folders: groupByFolder(sidecars).folders.length, current }
		}
		progress(path)
		try {
			for (;;) {
				const page = await seams.scan(path, at)
				sidecars = [...sidecars, ...page.sidecars]
				found.value = sidecars
				if (page.nextCursor === null) {
					break
				}
				at = page.nextCursor
				progress(at)
				if (stopRequested) {
					break
				}
				writeStored(seams.storage, ORPHANED_SCAN_KEY, JSON.stringify({ path, cursor: at, sidecars } satisfies InterruptedScan))
				if (pauseRequested) {
					status.value = 'paused'
					await new Promise<void>((resolve) => {
						releasePause = resolve
					})
					releasePause = null
					if (stopRequested) {
						break
					}
					status.value = 'running'
				}
			}
		} catch (error) {
			logger.error('Could not look for orphaned sidecars.', { error })
			removeStored(seams.storage, ORPHANED_SCAN_KEY)
			found.value = []
			status.value = 'failed'
			return
		}
		removeStored(seams.storage, ORPHANED_SCAN_KEY)
		progress(at)
		status.value = stopRequested ? 'stopped' : 'done'
	}

	/** Shows the job's counts while it runs. */
	function show(job: OrphanedTrashJob) {
		jobPath = job.path
		trashProgress.value = { total: job.total, answered: job.answered, trashed: job.trashed, skipped: job.answered - job.trashed }
	}

	/** Runs the server job while the page is open, a slice per request, until it ends; two failed requests in a row leave it to the server (XMP-009.26). */
	async function drive(first: OrphanedTrashJob | null) {
		let job = first
		let failures = 0
		while (job !== null && !jobEnded(job)) {
			const current = job
			show(current)
			try {
				job = await seams.runJob()
				failures = 0
			} catch (error) {
				failures++
				logger.warn('A run request of the orphaned-sidecar trash job failed.', { error })
				if (failures === 2) {
					lostContact(current)
					return
				}
				await seams.wait(JOB_POLL_SECONDS)
				continue
			}
			if (job !== null && !jobEnded(job) && job.answered === current.answered) {
				await seams.wait(JOB_POLL_SECONDS)
			}
		}
		finishTrash(job)
	}

	/** Leaves a job the page lost contact with to the server: what moved so far, the rest as without an answer, and a Retry that takes it up again. */
	function lostContact(job: OrphanedTrashJob) {
		found.value = []
		noAnswer.value = true
		detached.value = true
		report.value = { trashed: job.trashed, skipped: [], notSent: job.total - job.trashed + unsent.length }
		freed.value = job.freed
		retriable.value = []
		status.value = 'failed'
	}

	/** Shows the report of the ended job and picks the end state; a job that is gone ends the run. */
	function finishTrash(job: OrphanedTrashJob | null) {
		found.value = []
		if (job === null) {
			status.value = 'idle'
			return
		}
		show(job)
		const outcome = withUnsentSidecars(jobOutcome(job), unsent)
		report.value = outcome.report
		freed.value = job.freed
		retriable.value = outcome.retriable
		status.value = outcome.end
	}

	/** Starts the server job of `sidecars` and runs it (XMP-009.25); a refused start ends the run failed with nothing moved. */
	async function startTrash(path: string, sidecars: readonly OrphanedSidecar[]) {
		stopRequested = false
		jobPath = path
		phase.value = 'trash'
		status.value = 'running'
		trashProgress.value = { total: sidecars.length, answered: 0, trashed: 0, skipped: 0 }
		report.value = null
		noAnswer.value = false
		detached.value = false
		unsent = []
		let job: OrphanedTrashJob | null
		try {
			const lost = (error: unknown) => logger.warn('The start of the orphaned-sidecar trash job got no answer; sending it again', { error })
			const started = await startInParts(sidecars, { first: (part) => seams.startJob(path, part), later: (part) => seams.addJob(path, part), reread: () => seams.jobStatus(), lost })
			job = started.job
			unsent = started.unsent
		} catch (error) {
			logger.error('Could not start moving orphaned sidecars to the trash bin.', { error })
			found.value = []
			noAnswer.value = true
			report.value = { trashed: 0, skipped: [], notSent: sidecars.length }
			freed.value = 0
			retriable.value = sidecars
			status.value = 'failed'
			return
		}
		await drive(job)
	}

	/** Takes up the user's server job after a reload or on another device: runs it while it goes, else shows its report (XMP-009.26). */
	async function attach() {
		if (locked.value) {
			return
		}
		let job: OrphanedTrashJob | null
		try {
			job = await seams.jobStatus()
		} catch (error) {
			logger.error('Could not read the orphaned-sidecar trash job.', { error })
			return
		}
		if (job === null || locked.value) {
			return
		}
		phase.value = 'trash'
		status.value = job.state === 'stopping' ? 'stopping' : 'running'
		noAnswer.value = false
		detached.value = false
		await drive(job)
	}

	/** Lists the orphans below `path`; a going run stays. */
	async function scan(path: string) {
		if (!locked.value) {
			await scanFrom(path, null, [])
		}
	}

	/** Goes on with the scan a reload cut off, from its cursor with what it found. */
	async function resumeInterrupted() {
		const record = interrupted.value
		if (record !== null && !locked.value) {
			await scanFrom(record.path, record.cursor, record.sidecars)
		}
	}

	/** Moves the scanned list as a server job once the user confirmed it (XMP-009.10, .25). */
	async function move() {
		const sidecars = found.value
		if (locked.value || phase.value !== 'scan' || (status.value !== 'done' && status.value !== 'stopped') || sidecars.length === 0) {
			return
		}
		await startTrash(scannedPath, sidecars)
	}

	/** Sends again the sidecars that did not move and may move now as a new job, or takes up a job the page lost contact with (XMP-009.23). */
	async function retry() {
		if (locked.value || phase.value !== 'trash') {
			return
		}
		if (detached.value) {
			await attach()
			return
		}
		const again = retriable.value
		if (again.length > 0) {
			await startTrash(jobPath, again)
		}
	}

	/** Pauses the scan after the page in flight. */
	function pause() {
		if (status.value === 'running' && phase.value === 'scan') {
			pauseRequested = true
			status.value = 'pausing'
		}
	}

	/** Goes on with a paused scan. */
	function resume() {
		if (status.value === 'paused') {
			pauseRequested = false
			releasePause?.()
		}
	}

	/** Stops after the page or chunk in flight; what is done stays done (XMP-009.28). */
	function stop() {
		if (!['running', 'pausing', 'paused'].includes(status.value)) {
			return
		}
		stopRequested = true
		status.value = 'stopping'
		releasePause?.()
		if (phase.value === 'trash') {
			seams.stopJob().catch((error: unknown) => logger.error('Could not stop the orphaned-sidecar trash job.', { error }))
		}
	}

	/** Forgets an ended or interrupted run, so its job row goes until the next start. */
	function dismiss() {
		if (locked.value) {
			return
		}
		removeStored(seams.storage, ORPHANED_SCAN_KEY)
		interrupted.value = null
		if (phase.value === 'trash' && status.value !== 'idle') {
			seams.dismissJob().catch((error: unknown) => logger.error('Could not forget the orphaned-sidecar trash job.', { error }))
		}
		drop()
	}

	/** The job row: the scan counts what it found, the move what the server answered (APP-001.34). */
	function row(): JobRow | null {
		if (status.value === 'idle') {
			const record = interrupted.value
			return record === null ? null : { title: t('honeycomb', 'Sidecar scan'), status: 'stopped', done: record.sidecars.length, total: null, detail: record.path }
		}
		if (phase.value === 'trash') {
			return { title: t('honeycomb', 'Moving to trash'), status: status.value, done: trashProgress.value.answered, total: trashProgress.value.total, detail: '', pausable: false }
		}
		return { title: t('honeycomb', 'Sidecar scan'), status: status.value, done: scanProgress.value.found, total: null, detail: scanProgress.value.current, pausable: true }
	}

	const job: Job = { kind: 'orphaned-sidecars', row, pause, resume, stop, dismiss }

	return {
		status,
		phase,
		list: computed(() => groupByFolder(found.value)),
		scanProgress,
		trashProgress,
		report,
		freed,
		noAnswer,
		retriable,
		canRetry: computed(() => retriable.value.length > 0 || detached.value),
		locked,
		interrupted,
		job,
		scan,
		move,
		retry,
		pause,
		resume,
		stop,
		dismiss,
		drop,
		resumeInterrupted,
		attach,
	}
}

/** The run of the app shell. */
export type OrphanedSidecarsRun = ReturnType<typeof useOrphanedSidecars>
