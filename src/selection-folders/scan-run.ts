// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Job, JobRow } from '../shared/jobs.ts'
import type { RunAsk } from './scan-break.ts'
import type { LatestScan, ScanStatus } from './selection-folders-api.ts'
import type { ServerRunApi } from './server-run.ts'

import { computed, ref, shallowRef } from 'vue'
import { scanJobTitle } from './selection-folders-text.ts'
import { useServerRun } from './server-run.ts'

/** The server calls the scan needs. */
export interface ScanApi extends ServerRunApi<ScanStatus> {
	readonly start: (folderIds: readonly number[]) => Promise<ScanStatus>
	readonly latest: () => Promise<LatestScan>
}

/** Where the page's load of the last scan stands. */
export type LoadState = 'loading' | 'ready' | 'failed'
const LOAD_FAILED: LoadState = 'failed'

/** Whether the photos done or the pass changed between two answers. */
function moved(before: ScanStatus, after: ScanStatus): boolean {
	return before.scanId !== after.scanId || before.pass !== after.pass || before.level !== after.level || JSON.stringify(before.passes) !== JSON.stringify(after.passes)
}

/** The user's scan, which runs on the server, with its result (SELFOLDERS-002.14 to 002.16, ADR 0133). */
export function useSelectionFolderScan(api: ScanApi, onError: (error: unknown) => void, onUnsent: (kind: RunAsk, error: unknown) => void, onRefused: (error: unknown) => boolean = () => false) {
	const latest = shallowRef<LatestScan | null>(null)
	const load = ref<LoadState>('loading')
	let reads = 0
	let newest = 0

	const run = useServerRun<ScanStatus>(api, {
		idOf: (scan) => scan.scanId,
		isUnfinished: (scan) => !scan.done,
		moved,
		progressed: (before, now) => (now.finished.length === before.finished.length ? Promise.resolve() : refresh()),
		ended: (scan) => (scan === null ? reload() : refresh()),
		// A page that showed no scan yet reads the result when the user opens it.
		found: (now, before) => ((before !== null || latest.value !== null) && !hasRead(now) ? refresh() : Promise.resolve()),
		gone: async (): Promise<ScanStatus | null> => (latest.value === null ? run.current.value : (await readLatest()).scan),
	}, onError, onUnsent)
	const { current: scan, status, broken } = run

	/** Whether the last scan could not be read, so the page shows no scope screen. */
	const loadFailed = computed(() => load.value === LOAD_FAILED)
	/** Where the scan stands: the current pass, its photos done and their total. */
	const place = computed(() => {
		const now = scan.value
		if (now === null) {
			return null
		}
		const pass = now.pass === 'done' ? 'match' : now.pass
		return { pass, level: now.level, ...now.passes[pass] }
	})

	/** Reads the last scan with its result; an answer older than one already shown is not shown. */
	async function readLatest(): Promise<LatestScan> {
		const read = ++reads
		const answer = await api.latest()
		if (read > newest) {
			newest = read
			latest.value = answer
		}
		return answer
	}

	/** Whether the result read last is the one of this answer. */
	function hasRead(now: ScanStatus): boolean {
		const read = latest.value?.scan ?? null
		return read !== null && read.state === now.state && !moved(read, now)
	}

	/** Reads the last scan, and takes over a run that is on. */
	async function reload() {
		load.value = 'loading'
		try {
			const answer = await readLatest()
			load.value = 'ready'
			run.show(answer.scan)
		} catch (error) {
			load.value = LOAD_FAILED
			onError(error)
		}
	}

	/** Refreshes the last scan so finished folders appear while the rest runs; a failed refresh waits for the next one. */
	async function refresh() {
		try {
			await readLatest()
		} catch (error) {
			onError(error)
		}
	}

	/** Starts a scan of the folders; while one runs the page stays with it. Answers false when the server refused it and the user was told why. */
	const start = (folderIds: readonly number[]) => run.start(() => api.start(folderIds), refresh, onRefused)

	/** The run in the job list, null without one. */
	function row(): JobRow | null {
		const at = place.value
		if (status.value === 'idle' || at === null) {
			return null
		}
		return { title: scanJobTitle(), status: status.value, done: at.done, total: at.total, detail: '', pausable: true, resumable: broken.value !== null }
	}

	const job: Job = { kind: 'selection-folders-scan', row, ...run.steer }

	return { status, scan, latest, load, loadFailed, broken, place, job, attach: run.attach, reload, start, resume: run.resume, pause: run.pause, stop: run.stop, dismiss: run.dismiss }
}
