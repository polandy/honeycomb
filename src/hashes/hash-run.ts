// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HashState } from '../logic/hash-progress.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { StoredVisualHash } from '../logic/visual-hash.ts'

import { computed, ref, shallowRef, triggerRef } from 'vue'
import { hashProgressOf } from '../logic/hash-progress.ts'
import { sendLimited } from '../logic/retry-after.ts'
import { VISUAL_HASH_METHOD } from '../logic/visual-hash.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** How many computed hashes one save of a run carries at most (SERIES-004.5). */
export const HASH_RUN_SAVE_BATCH = 250

/** A photo of the user without a hash of its current version, as the server lists it (ADR 0025). */
export interface MissingPicture {
	readonly fileId: PictureId
	readonly etag: string
	readonly mtime: number
	readonly path: string
}

/** One page of missing hashes; `nextCursor` is the cursor of the following page, `null` after the last. */
export interface MissingPage {
	readonly pictures: MissingPicture[]
	readonly nextCursor: string | null
}

/** What a run needs from the server and the workers. */
export interface HashRunSeams {
	readonly listMissing: (path: string, cursor: string) => Promise<MissingPage>
	readonly hash: (picture: MissingPicture) => Promise<string>
	readonly save: (hashes: readonly StoredVisualHash[]) => Promise<number[]>
	/** Resolves after the given seconds; a save the server limits waits with it (ADR 0026). */
	readonly wait: (seconds: number) => Promise<void>
	readonly workers: number
	readonly saveBatch?: number
}

/** Where a run stands; `pausing` waits for the work in flight, a limited save included. */
export type HashRunStatus = 'idle' | 'running' | 'pausing' | 'paused' | 'cancelled' | 'done'

/** Why a run paused by itself: a save or a page of missing hashes failed. */
export type HashRunProblem = 'save' | 'page'

/** A pausable run that hashes the missing pictures below a folder in workers and saves them in batches, a failure never twice (SERIES-004). */
export function useHashRun(seams: HashRunSeams) {
	const saveBatch = seams.saveBatch ?? HASH_RUN_SAVE_BATCH
	const status = ref<HashRunStatus>('idle')
	const problem = ref<HashRunProblem | null>(null)
	const listed = ref(false)
	const waiting = ref<number | null>(null)
	const states = shallowRef(new Map<number, { picture: MissingPicture, state: HashState }>())
	let run = 0
	let folder = ''
	let cursor = ''
	let queue: MissingPicture[] = []
	let next = 0
	let unsaved: StoredVisualHash[] = []
	let hashing = 0
	let loading = false
	let saving = false
	let cancelling = false

	const counts = ref({ hashed: 0, failed: 0, total: 0 })
	const progress = computed(() => hashProgressOf(counts.value, problem.value === 'save'))
	const failedPaths = computed(() => [...states.value.values()].filter((each) => each.state === 'failed').map((each) => each.picture.path))

	/** Sets the state of one picture and lets the progress know. */
	function mark(fileId: PictureId, state: HashState) {
		const picture = states.value.get(fileId)!
		if (picture.state !== 'pending') {
			counts.value[picture.state]--
		}
		picture.state = state
		if (state !== 'pending') {
			counts.value[state]++
		}
		counts.value = { ...counts.value }
		triggerRef(states)
	}

	/** Hands out the next work the status allows, and settles the status once nothing is in flight. */
	function pump() {
		if (status.value === 'running') {
			if (!loading && !listed.value) {
				fireAndLog(loadPage(run), 'Could not load a page of pictures to hash')
			}
			while (hashing < seams.workers && next < queue.length) {
				fireAndLog(hashOne(run, queue[next++]!), 'Could not hash a picture')
			}
			if (unsaved.length >= saveBatch && !saving) {
				fireAndLog(save(run), 'Could not save the visual hashes')
			}
		}
		const idle = hashing === 0 && !saving
		if (!idle || !['running', 'pausing'].includes(status.value)) {
			return
		}
		const finished = status.value === 'running' && !loading && listed.value && next >= queue.length
		if (unsaved.length > 0 && problem.value !== 'save' && (finished || status.value === 'pausing')) {
			fireAndLog(save(run), 'Could not save the visual hashes')
		} else if (status.value === 'pausing') {
			status.value = cancelling ? 'cancelled' : 'paused'
		} else if (finished) {
			status.value = 'done'
		}
	}

	/** Asks for the next page of missing pictures and queues them; a failed page pauses the run. */
	async function loadPage(of: number) {
		loading = true
		try {
			const page = await seams.listMissing(folder, cursor)
			if (of !== run) {
				return
			}
			page.pictures.forEach((picture) => states.value.set(picture.fileId, { picture, state: 'pending' }))
			counts.value = { ...counts.value, total: states.value.size }
			triggerRef(states)
			queue.push(...page.pictures)
			cursor = page.nextCursor ?? cursor
			listed.value = page.nextCursor === null
		} catch (error) {
			logger.warn('Could not load the photos without a visual hash', { error, cursor })
			if (of === run) {
				problem.value = 'page'
				pause()
			}
		} finally {
			if (of === run) {
				loading = false
				pump()
			}
		}
	}

	/** Hashes one picture in a worker; a failure marks it failed for the rest of the run. */
	async function hashOne(of: number, picture: MissingPicture) {
		hashing++
		try {
			const hash = await seams.hash(picture)
			if (of === run) {
				unsaved.push({ fileId: picture.fileId, etag: picture.etag, method: VISUAL_HASH_METHOD, hash })
				mark(picture.fileId, 'hashed')
			}
		} catch (error) {
			logger.warn('Could not hash the preview', { error, fileId: picture.fileId })
			if (of === run) {
				mark(picture.fileId, 'failed')
			}
		} finally {
			if (of === run) {
				hashing--
				pump()
			}
		}
	}

	/** Saves one batch; a failed save puts it back and pauses the run. */
	async function save(of: number) {
		saving = true
		const batch = unsaved.slice(0, saveBatch)
		unsaved = unsaved.slice(saveBatch)
		try {
			const saved = new Set(await sendLimited(() => seams.save(batch), seams.wait, (seconds) => {
				waiting.value = seconds
			}, () => of === run) ?? [])
			if (of === run) {
				batch.filter((each) => !saved.has(each.fileId)).forEach((each) => mark(each.fileId, 'failed'))
			}
		} catch (error) {
			logger.warn('Could not save the visual hashes', { error, count: batch.length })
			if (of === run) {
				unsaved = [...batch, ...unsaved]
				problem.value = 'save'
				pause()
			}
		} finally {
			if (of === run) {
				saving = false
				pump()
			}
		}
	}

	/** Starts afresh with the missing hashes below `path`; work of an earlier run is dropped. */
	function start(path: string) {
		run++
		folder = path
		cursor = ''
		queue = []
		next = 0
		unsaved = []
		hashing = 0
		loading = false
		saving = false
		cancelling = false
		problem.value = null
		waiting.value = null
		listed.value = false
		states.value = new Map()
		counts.value = { hashed: 0, failed: 0, total: 0 }
		status.value = 'running'
		pump()
	}

	/** Hands out no further picture; the status turns `paused` once the hashes in flight are saved, a page load goes on. */
	function pause() {
		if (status.value === 'running') {
			status.value = 'pausing'
			pump()
		}
	}

	/** Ends the run like a pause does: the hashes in flight are saved, then the status is `cancelled` and `resume` does nothing. */
	function cancel() {
		if (status.value === 'paused') {
			status.value = 'cancelled'
		} else if (status.value === 'running' || status.value === 'pausing') {
			cancelling = true
			pause()
		}
	}

	/** Goes on from where the run paused, and sends a failed save again. */
	function resume() {
		if (status.value === 'paused') {
			problem.value = null
			status.value = 'running'
			pump()
		}
	}

	return { status, problem, waiting, progress, listed, failedPaths, start, pause, resume, cancel }
}
