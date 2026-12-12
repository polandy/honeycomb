// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RestoreResponseFile } from '../api/rejects.ts'
import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { TrashExpectation, TrashRequestFile, TrashResponseFile } from '../logic/trash-report.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Job, Jobs } from '../shared/jobs.ts'

import { isOriginalsProtected } from '../api/core.ts'
import { storedQueueKey } from '../logic/delete-queue-storage.ts'
import { memberIds } from '../logic/pairing.ts'
import { asRateLimited } from '../logic/retry-after.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { tabLock } from '../shared/tab-lock.ts'
import { useDeleteJob } from '../trash/delete-job.ts'
import { deleteQueueStore } from '../trash/delete-queue-store.ts'

const REJECTED = 'rejected'

/** The requests of the background delete: trash with an expectation, and restore. */
export interface DeleteJobApi {
	readonly trash: (pictures: readonly (readonly TrashRequestFile[])[], expect: TrashExpectation | null) => Promise<TrashResponseFile[][]>
	readonly restore: (pictures: readonly (readonly number[])[]) => Promise<RestoreResponseFile[][]>
}

/** What the app hands the background delete. */
export interface AppDeleteJobContext {
	readonly api: DeleteJobApi
	readonly now: () => number
	readonly wait: (seconds: number) => Promise<void>
	readonly permanentDelete: () => boolean
	readonly announce: (text: string) => void
	/** Where the run's queue is kept for a resume, per user (DELETE-005.34). */
	readonly storage: BrowserStorage
	readonly user: string | null
	readonly originalsProtected: boolean
}

/** The app parts the background delete reaches, set up after it, as they need it. */
export interface AppDeleteJobParts {
	readonly relist: (failed: readonly QueuedPicture[]) => Promise<QueuedPicture[]>
	/** Takes moved files out of the open cull. */
	readonly removeFiles: (fileIds: ReadonlySet<number>) => void
	/** Lists the folders again without a visible scan, so their counts drop in place. */
	readonly refresh: () => Promise<void>
	/** Shows the grid's own trash run. */
	readonly showRun: () => void
}

/** The app's background delete, sharing the one *trash* row under Background jobs with the grid's delete run (DELETE-005.25). */
export function useAppDeleteJob(context: AppDeleteJobContext, jobs: Pick<Jobs, 'register'>) {
	let parts: AppDeleteJobParts | null = null
	/** The parts handed over by connect. */
	function connected(): AppDeleteJobParts {
		if (parts === null) {
			throw new Error('The background delete is not connected')
		}
		return parts
	}

	let refreshing: Promise<void> | null = null
	let again = false
	/** Refreshes the folders, once more after the one on its way when asked meanwhile. */
	function refresh() {
		if (refreshing !== null) {
			again = true
			return
		}
		refreshing = connected().refresh().finally(() => {
			refreshing = null
			if (again) {
				again = false
				refresh()
			}
		})
		fireAndLog(refreshing, 'Could not refresh the folders after a delete')
	}

	const queue = useDeleteJob({
		send: (pictures) => context.api.trash(pictures, REJECTED).catch((error: unknown) => {
			throw asRateLimited(error)
		}),
		restore: context.api.restore,
		relist: (failed) => connected().relist(failed),
		wait: context.wait,
		now: context.now,
		permanentDelete: context.permanentDelete,
		protectedError: isOriginalsProtected,
		announce: context.announce,
		answered: (fileIds) => connected().removeFiles(fileIds),
		ended: refresh,
		store: deleteQueueStore(context.storage, context.user),
		lock: tabLock(storedQueueKey(context.user ?? '')),
		originalsProtected: () => context.originalsProtected,
	})
	fireAndLog(queue.offerStored(), 'Could not offer the paused delete')

	let grid: Job | null = null
	/** The queue's job while it has a run, else the grid's. */
	const active = () => (queue.phase.value !== null || grid === null ? queue.job : grid)
	jobs.register({
		kind: 'trash',
		row: () => queue.job.row() ?? grid?.row() ?? null,
		stop: () => active().stop(),
		open: () => (active() === queue.job ? queue.open() : connected().showRun()),
		dismiss: () => active().dismiss(),
	})

	/** Where the grid's delete run registers its job, inside the shared row. */
	const gridJobs: Pick<Jobs, 'register'> = {
		register: (job) => {
			if (grid !== null) {
				throw new Error(`A job of the kind ${job.kind} is already registered`)
			}
			grid = job
		},
	}

	/** Wraps a flag save so a photo flagged other than rejected leaves the queue first (DELETE-005.28). */
	function keeping<Item extends { readonly fileId: number, readonly flag: string }, Rest extends unknown[], Result>(save: (items: readonly Item[], ...rest: Rest) => Result) {
		return (items: readonly Item[], ...rest: Rest): Result => {
			queue.keep(items.filter((item) => item.flag !== REJECTED).map((item) => item.fileId))
			return save(items, ...rest)
		}
	}

	/** Wraps the sidecar writes so a photo the run holds gets none: its files are on their way to the trash (DELETE-005.26). */
	function sparing<Writes extends SidecarWrites>(sidecars: Writes): Writes {
		const free = (pictures: readonly Picture<ListingEntry>[]) => pictures.filter((picture) => queue.markOf(memberIds(picture)) === null)
		return {
			...sidecars,
			write: (pictures, ...rest) => sidecars.write(free(pictures), ...rest),
			writeTags: (pictures, ...rest) => sidecars.writeTags(free(pictures), ...rest),
		}
	}

	/** Hands over the parts set up after the delete job. */
	function connect(next: AppDeleteJobParts) {
		parts = next
	}

	return { ...queue, gridJobs, keeping, sparing, connect }
}
