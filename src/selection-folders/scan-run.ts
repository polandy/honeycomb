import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LatestScan, ScanStatus } from './selection-folders-api.ts'

import { computed, ref, shallowRef } from 'vue'
import { scanJobTitle } from './selection-folders-text.ts'

/** The server calls the scan needs. */
export interface ScanApi {
	readonly start: (folderIds: readonly number[]) => Promise<ScanStatus>
	readonly run: (scanId: string) => Promise<ScanStatus>
	readonly stop: (scanId: string) => Promise<ScanStatus>
	readonly latest: () => Promise<LatestScan>
}

/** Where the page's load of the last scan stands. */
export type LoadState = 'loading' | 'ready' | 'failed'
const LOAD_FAILED: LoadState = 'failed'

/** The scan job of the page: starts, runs chunk after chunk, pauses, stops and resumes a scan the server keeps (SELFOLDERS-002.14 to 002.16). */
export function useSelectionFolderScan(api: ScanApi, onError: (error: unknown) => void) {
	const status = ref<'idle' | JobStatus>('idle')
	const scan = shallowRef<ScanStatus | null>(null)
	const latest = shallowRef<LatestScan | null>(null)
	const load = ref<LoadState>('loading')
	let pauseRequested = false
	let stopRequested = false
	let releasePause: (() => void) | null = null

	/** Whether the last scan could not be read, so the page shows no scope screen. */
	const loadFailed = computed(() => load.value === LOAD_FAILED)
	/** A scan the server kept unfinished and nobody stopped: left by a reload, the page offers *Resume*. */
	const interrupted = computed(() => status.value === 'idle' && scan.value !== null && !scan.value.done)
	/** Where the scan stands: the current pass, its photos done and their total. */
	const place = computed(() => {
		const current = scan.value
		if (current === null) {
			return null
		}
		const pass = current.pass === 'done' ? 'match' : current.pass
		return { pass, level: current.level, ...current.passes[pass] }
	})

	/**
	 *
	 */
	async function reload() {
		load.value = 'loading'
		try {
			const answer = await api.latest()
			latest.value = answer
			if (status.value === 'idle') {
				scan.value = answer.scan
			}
			load.value = 'ready'
		} catch (error) {
			load.value = 'failed'
			onError(error)
		}
	}

	/** Refreshes the last scan so finished folders appear while the rest runs; a failed refresh waits for the next chunk. */
	async function refresh() {
		try {
			latest.value = await api.latest()
		} catch (error) {
			onError(error)
		}
	}

	/**
	 *
	 */
	async function waitWhilePaused() {
		if (!pauseRequested) {
			return
		}
		status.value = 'paused'
		await new Promise<void>((resolve) => {
			releasePause = resolve
		})
		releasePause = null
		status.value = 'running'
	}

	/**
	 *
	 */
	async function drive(first: ScanStatus) {
		scan.value = first
		let finished = first.finished.length
		await refresh()
		while (!scan.value.done) {
			await waitWhilePaused()
			if (stopRequested) {
				scan.value = await api.stop(scan.value.scanId)
				break
			}
			scan.value = await api.run(scan.value.scanId)
			if (scan.value.finished.length !== finished) {
				finished = scan.value.finished.length
				await refresh()
			}
		}
		status.value = scan.value.stopped ? 'stopped' : 'done'
		await refresh()
	}

	/**
	 *
	 */
	async function guarded(work: () => Promise<void>) {
		pauseRequested = false
		stopRequested = false
		status.value = 'running'
		try {
			await work()
		} catch (error) {
			status.value = 'failed'
			onError(error)
		}
	}

	/** Starts a scan of the folders. */
	function start(folderIds: readonly number[]) {
		return guarded(async () => drive(await api.start(folderIds)))
	}

	/** Goes on with the scan a reload left (SELFOLDERS-002.16). */
	function resume() {
		if (releasePause !== null) {
			pauseRequested = false
			releasePause()
			return Promise.resolve()
		}
		const left = scan.value
		return left === null || left.done ? Promise.resolve() : guarded(() => drive(left))
	}

	/** Sends no further chunk until *Resume*. */
	function pause() {
		if (status.value === 'running') {
			pauseRequested = true
			status.value = 'pausing'
		}
	}

	/** Ends the scan after the chunk in flight. */
	function stop() {
		if (status.value === 'running' || status.value === 'pausing' || status.value === 'paused') {
			stopRequested = true
			pauseRequested = false
			status.value = 'stopping'
			releasePause?.()
		}
	}

	/** Lets the next page open start fresh: the ended job leaves the job list. */
	function dismiss() {
		if (status.value !== 'running' && status.value !== 'pausing' && status.value !== 'paused' && status.value !== 'stopping') {
			status.value = 'idle'
		}
	}

	/**
	 *
	 */
	function row(): JobRow | null {
		const at = place.value
		if (status.value === 'idle' || at === null) {
			return null
		}
		return { title: scanJobTitle(), status: status.value, done: at.done, total: at.total, detail: '', pausable: true }
	}

	const job: Job = { kind: 'selection-folders-scan', row, pause, resume: () => {
		resume().catch(onError)
	}, stop, dismiss }

	return { status, scan, latest, load, loadFailed, interrupted, place, job, reload, start, resume, pause, stop, dismiss }
}
