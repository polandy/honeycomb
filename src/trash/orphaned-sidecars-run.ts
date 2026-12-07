// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InterruptedScan, OrphanedSidecar, OrphanedSidecarAnswer, OrphanedSidecarPage, OrphanedSidecarReport } from '../logic/orphaned-sidecars.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'

import { computed, ref, shallowRef } from 'vue'
import { groupByFolder, moveReport, parseInterruptedScan } from '../logic/orphaned-sidecars.ts'
import { ADAPTIVE_BATCHES, nextBatchSize } from '../logic/request-chunks.ts'
import { MAX_RETRY_AFTER_SECONDS, RateLimitedError } from '../logic/retry-after.ts'
import { readStored, removeStored, writeStored } from '../shared/browser-storage.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'

/** The storage key of the record of a going scan (XMP-009.22). */
export const ORPHANED_SCAN_KEY = 'honeycomb.orphaned-sidecars.scan'

type TrashedSidecar = Pick<OrphanedSidecar, 'fileId' | 'etag'>

/** What the run needs from the server, a wait and a clock in milliseconds. */
export interface OrphanedSidecarApi {
	readonly scan: (path: string, cursor: string) => Promise<OrphanedSidecarPage>
	readonly trash: (sidecars: readonly TrashedSidecar[]) => Promise<OrphanedSidecarAnswer[]>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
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

/** The answers after which a sidecar may move now, so a retry sends it again. */
const RETRIABLE: readonly OrphanedSidecarAnswer['result'][] = ['locked', 'failed']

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
	let sentAll: readonly OrphanedSidecar[] = []
	let answers = new Map<number, OrphanedSidecarAnswer>()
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
		sentAll = []
		answers = new Map()
	}

	/** Lists every orphaned sidecar below `path`, page after page, from `cursor` on with `before` already found (XMP-009.11). */
	async function scanFrom(path: string, cursor: string | null, before: readonly OrphanedSidecar[]) {
		drop()
		stopRequested = false
		pauseRequested = false
		phase.value = 'scan'
		status.value = 'running'
		interrupted.value = null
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

	/** Moves the found list to the trash bin in requests sized by their answer time; a request that fails twice ends the run (XMP-009.12, .15, .16). */
	async function trashSidecars(sent: readonly OrphanedSidecar[]) {
		stopRequested = false
		phase.value = 'trash'
		status.value = 'running'
		trashProgress.value = { total: sent.length, answered: 0, trashed: 0, skipped: 0 }
		noAnswer.value = false
		let size = ADAPTIVE_BATCHES.first
		for (let start = 0; start < sent.length && !stopRequested;) {
			const batch = sent.slice(start, start + size)
			const began = seams.now()
			try {
				const { answer, retried } = await trashOnceMore(batch.map(({ fileId, etag }) => ({ fileId, etag })))
				answer.forEach((each) => answers.set(each.fileId, each))
				const progress = trashProgress.value
				const trashed = answer.filter(({ result }) => result === 'trashed').length
				trashProgress.value = { ...progress, answered: progress.answered + batch.length, trashed: progress.trashed + trashed, skipped: progress.skipped + answer.length - trashed }
				size = retried ? ADAPTIVE_BATCHES.first : nextBatchSize(size, seams.now() - began)
			} catch (error) {
				logger.error('Could not move orphaned sidecars to the trash bin.', { error })
				noAnswer.value = true
				break
			}
			start += batch.length
		}
		finishTrash()
	}

	/** Builds the report from every answer so far and picks the end state. */
	function finishTrash() {
		const result = moveReport(sentAll, [...answers.values()])
		report.value = result
		const trashedIds = new Set([...answers.values()].filter(({ result: each }) => each === 'trashed').map(({ fileId }) => fileId))
		freed.value = sentAll.filter(({ fileId }) => trashedIds.has(fileId)).reduce((sum, { size }) => sum + size, 0)
		retriable.value = sentAll.filter(({ fileId }) => {
			const answer = answers.get(fileId)
			return answer === undefined || RETRIABLE.includes(answer.result)
		})
		found.value = []
		if (stopRequested) {
			status.value = 'stopped'
		} else if (result.skipped.length === 0 && result.notSent === 0) {
			status.value = 'done'
		} else {
			status.value = result.trashed === 0 && result.skipped.length === 0 ? 'failed' : 'partial'
		}
	}

	/** Sends one request, once more after a failure; a second failure rejects. */
	async function trashOnceMore(batch: readonly TrashedSidecar[]): Promise<{ answer: OrphanedSidecarAnswer[], retried: boolean }> {
		try {
			return { answer: await trashLimited(batch), retried: false }
		} catch (error) {
			logger.warn('A trash request for orphaned sidecars failed; sending it once more.', { error })
			return { answer: await trashLimited(batch), retried: true }
		}
	}

	/** Sends one request until the server no longer limits it, waiting as each `429` asks. */
	async function trashLimited(batch: readonly TrashedSidecar[]): Promise<OrphanedSidecarAnswer[]> {
		for (;;) {
			try {
				return await seams.trash(batch)
			} catch (error) {
				if (!(error instanceof RateLimitedError)) {
					throw error
				}
				await seams.wait(Math.min(error.seconds, MAX_RETRY_AFTER_SECONDS))
			}
		}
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

	/** Moves the scanned list once the user confirmed it (XMP-009.10). */
	async function move() {
		const sidecars = found.value
		if (locked.value || phase.value !== 'scan' || (status.value !== 'done' && status.value !== 'stopped') || sidecars.length === 0) {
			return
		}
		sentAll = sidecars
		answers = new Map()
		await trashSidecars(sidecars)
	}

	/** Sends again the sidecars that did not move and may move now (XMP-009.23). */
	async function retry() {
		const again = retriable.value
		if (locked.value || phase.value !== 'trash' || again.length === 0) {
			return
		}
		again.forEach(({ fileId }) => answers.delete(fileId))
		await trashSidecars(again)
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

	/** Stops after the request in flight; what is done stays done. */
	function stop() {
		if (['running', 'pausing', 'paused'].includes(status.value)) {
			stopRequested = true
			status.value = 'stopping'
			releasePause?.()
		}
	}

	/** Forgets an ended or interrupted run, so its job row goes until the next start. */
	function dismiss() {
		if (locked.value) {
			return
		}
		removeStored(seams.storage, ORPHANED_SCAN_KEY)
		interrupted.value = null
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
	}
}

/** The run of the app shell. */
export type OrphanedSidecarsRun = ReturnType<typeof useOrphanedSidecars>
