import type { FolderRunState, InterruptedRun } from '../logic/similarity-folders.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HashRunSeams } from './hash-run.ts'
import type { SharpnessRunSeams } from './sharpness-run.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { coveringFolder, folderRunState, parseChosenFolders, parseInterruptedRun, scannedFolders, toggleFolder } from '../logic/similarity-folders.ts'
import { readStored, removeStored, writeStored } from '../shared/browser-storage.ts'
import { isJobEnd } from '../shared/jobs.ts'
import { t } from '../shared/l10n.ts'
import { useHashRun } from './hash-run.ts'
import { useRunEta } from './pass-eta.ts'
import { useSharpnessRun } from './sharpness-run.ts'

/** The storage key of the chosen folders, remembered for the next visit (SERIES-004.29). */
export const SIMILARITY_FOLDERS_KEY = 'honeycomb.similarity.folders'

/** The storage key of the record of a going run (SERIES-004.35). */
export const SIMILARITY_RUN_KEY = 'honeycomb.similarity.run'

/** Where the whole run stands: the hashes, then the sharpness. */
export type SimilarityRunStatus = JobStatus | 'idle'

/** One chosen folder of a run: where it stands, the folder covering it, and photos done of found. */
export interface SimilarityFolderRow {
	readonly path: string
	readonly state: FolderRunState | 'covered'
	readonly covering: string | null
	readonly done: number
	readonly found: number
}

/** What the Similarity run needs: the seams of both passes, the browser's storage and a clock in milliseconds. */
export interface SimilarityRunSeams {
	readonly hashes: HashRunSeams
	readonly sharpness: SharpnessRunSeams
	readonly storage: BrowserStorage
	readonly now: () => number
}

/** The Similarity run over several folders, as a background job of the app shell (SERIES-004, APP-001.34). */
export function useSimilarityRun(seams: SimilarityRunSeams) {
	const hashes = useHashRun(seams.hashes)
	const sharpness = useSharpnessRun(seams.sharpness)
	const chosen = shallowRef<readonly string[]>(parseChosenFolders(readStored(seams.storage, SIMILARITY_FOLDERS_KEY)))
	const interrupted = shallowRef<InterruptedRun | null>(parseInterruptedRun(readStored(seams.storage, SIMILARITY_RUN_KEY)))
	const runPaths = shallowRef<readonly string[]>([])
	const stopRequested = ref(false)
	const dismissed = ref(false)

	const status = computed<SimilarityRunStatus>(() => {
		switch (hashes.status.value) {
			case 'running': return 'running'
			case 'pausing': return stopRequested.value ? 'stopping' : 'pausing'
			case 'paused': return 'paused'
			case 'cancelled': return 'stopped'
			case 'done': return sharpness.status.value === 'idle' ? 'running' : sharpnessStatus(sharpness.status.value)
			default: return 'idle'
		}
	})
	const locked = computed(() => status.value === 'running' || status.value === 'pausing' || status.value === 'paused')
	const startable = computed(() => chosen.value.length > 0 && !locked.value && status.value !== 'stopping')
	const hashing = computed(() => hashes.status.value === 'running' || hashes.status.value === 'pausing')
	const measuring = computed(() => hashes.status.value === 'done' && sharpness.status.value !== 'idle')
	const hashDone = computed(() => hashes.progress.value.hashed + hashes.progress.value.failed)
	const sharpnessDone = computed(() => sharpness.progress.value.measured + sharpness.progress.value.failed)
	const hashEta = useRunEta({ now: seams.now, done: hashDone, total: computed(() => hashes.progress.value.total), final: hashes.listed, active: hashing })
	const sharpnessEta = useRunEta({
		now: seams.now,
		done: sharpnessDone,
		total: computed(() => sharpness.progress.value.total),
		final: computed(() => true),
		active: computed(() => sharpness.status.value === 'running'),
	})

	const folderRows = computed<SimilarityFolderRow[]>(() => {
		const stopped = stopRequested.value || hashes.status.value === 'cancelled'
		return runPaths.value.map((path) => {
			const covering = coveringFolder(runPaths.value, path)
			const folder = hashes.folders.value.find((each) => each.path === path)
			if (covering !== null || folder === undefined) {
				return { path, state: 'covered', covering, done: 0, found: 0 }
			}
			return { path, state: folderRunState(folder, folder.started, stopped), covering, done: folder.hashed + folder.failed, found: folder.found }
		})
	})

	watch(chosen, (paths) => writeStored(seams.storage, SIMILARITY_FOLDERS_KEY, JSON.stringify(paths)), { flush: 'sync' })
	watch(() => hashes.status.value, (now) => {
		if (now === 'done') {
			sharpness.start(scannedFolders(runPaths.value))
		}
	}, { flush: 'sync' })
	watch([status, hashDone], ([now]) => {
		if (now === 'idle' || stopRequested.value) {
			return
		}
		if (isJobEnd(now)) {
			removeStored(seams.storage, SIMILARITY_RUN_KEY)
		} else {
			writeStored(seams.storage, SIMILARITY_RUN_KEY, JSON.stringify({ paths: runPaths.value, done: hashDone.value, total: hashes.progress.value.total }))
		}
	}, { flush: 'sync' })

	/** Ticks a folder, or lets go of it; the choice stays as it is while a run goes (SERIES-004.32). */
	function toggle(path: string) {
		if (!locked.value) {
			chosen.value = toggleFolder(chosen.value, path)
		}
	}

	/** Lets go of a chosen folder. */
	function remove(path: string) {
		if (!locked.value) {
			chosen.value = chosen.value.filter((each) => each !== path)
		}
	}

	/** Lets go of every chosen folder. */
	function clear() {
		if (!locked.value) {
			chosen.value = []
		}
	}

	/** Starts the hashes of the chosen folders, one after the other; the sharpness follows once they are done. */
	function start() {
		if (!startable.value) {
			return
		}
		interrupted.value = null
		dismissed.value = false
		stopRequested.value = false
		runPaths.value = [...chosen.value]
		hashes.start(scannedFolders(runPaths.value))
	}

	/** Pauses the pass that runs. */
	function pause() {
		if (measuring.value) {
			sharpness.pause()
		} else {
			hashes.pause()
		}
	}

	/** Resumes the pass that paused. */
	function resume() {
		if (measuring.value) {
			sharpness.resume()
		} else {
			hashes.resume()
		}
	}

	/** Ends the run; saved work stays, and the record of the run goes. */
	function stop() {
		stopRequested.value = true
		hashes.cancel()
		sharpness.cancel()
		removeStored(seams.storage, SIMILARITY_RUN_KEY)
	}

	/** Starts again the run that was going when honeycomb was left, with its folders (SERIES-004.35). */
	function resumeInterrupted() {
		if (interrupted.value !== null && !locked.value) {
			chosen.value = interrupted.value.paths
			start()
		}
	}

	/** Forgets an ended or interrupted run, so its job row goes until the next start. */
	function dismiss() {
		removeStored(seams.storage, SIMILARITY_RUN_KEY)
		interrupted.value = null
		dismissed.value = true
	}

	/** The job row of the run: photos hashed and the folder, then the sharpness (APP-001.34). */
	function row(): JobRow | null {
		const title = t('honeycomb', 'Similarity')
		if (dismissed.value) {
			return null
		}
		if (interrupted.value !== null) {
			return { title, status: 'stopped', done: interrupted.value.done, total: interrupted.value.total, detail: '' }
		}
		const now = status.value
		if (now === 'idle') {
			return null
		}
		const ended = isJobEnd(now)
		if (hashes.status.value !== 'done') {
			const started = hashes.folders.value.filter((folder) => folder.started).length
			const detail = ended ? '' : t('honeycomb', 'folder {n} of {count}', { n: started, count: hashes.folders.value.length })
			return { title, status: now, done: hashDone.value, total: hashes.progress.value.total, detail }
		}
		return { title, status: now, done: sharpnessDone.value, total: sharpness.progress.value.total, detail: ended ? '' : t('honeycomb', 'Sharpness') }
	}

	const job: Job = { kind: 'similarity', row, pause, resume, stop, dismiss }

	return {
		hashes,
		sharpness,
		chosen,
		interrupted,
		status,
		locked,
		startable,
		hashing,
		measuring,
		hashEta,
		sharpnessEta,
		folderRows,
		job,
		toggle,
		remove,
		clear,
		start,
		pause,
		resume,
		stop,
		resumeInterrupted,
	}
}

/** The Similarity run. */
export type SimilarityRun = ReturnType<typeof useSimilarityRun>

/** The run status of the sharpness pass once it started. */
function sharpnessStatus(status: 'running' | 'paused' | 'cancelled' | 'done'): SimilarityRunStatus {
	return status === 'cancelled' ? 'stopped' : status
}
