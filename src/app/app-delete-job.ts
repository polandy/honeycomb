import type { RejectsRunApi } from '../api/rejects-run.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DecisionField } from '../logic/decision.ts'
import type { RestoreRequest } from '../logic/delete-queue.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { TrashResponseFile } from '../logic/trash-report.ts'
import type { Jobs } from '../shared/jobs.ts'

import { isOriginalsProtected } from '../api/core.ts'
import { FLAG_FIELDS } from '../logic/decision.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { memberIds } from '../logic/pairing.ts'
import { IN_TRASH_RUN } from '../logic/sidecar-sync.ts'
import { TRASH_MARK } from '../logic/trash-mark.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useDeleteJob } from '../trash/delete-job.ts'

/** The marks of a photo whose files are on their way to the trash; one that failed stays and is written again. */
const HELD: ReadonlySet<TrashMark | null> = new Set([TRASH_MARK.queued, TRASH_MARK.moving])

/** The requests of the background delete: the server's run, and restore. */
export interface DeleteJobApi {
	readonly run: RejectsRunApi
	readonly restore: (pictures: readonly RestoreRequest[]) => Promise<RestoreResponseFile[][]>
}

/** What the app hands the background delete. */
export interface AppDeleteJobContext {
	readonly api: DeleteJobApi
	readonly now: () => number
	readonly wait: (seconds: number) => Promise<void>
	readonly permanentDelete: () => boolean
	readonly announce: (text: string) => void
	readonly schedule: Schedule
}

/** The app parts the background delete reaches, set up after it, as they need it. */
export interface AppDeleteJobParts {
	/** Takes the files an answer moved out of the open cull and its loupe. */
	readonly takeOut: (files: readonly TrashResponseFile[]) => void
	/** Hears that a run ended while the page was open. */
	readonly ended: () => void
	/** Shows files a restore brought back. */
	readonly restored: (fileIds: ReadonlySet<number>, folders: ReadonlySet<string>) => void
	/** Lists the folders again without a visible scan, so their counts drop in place. */
	readonly refresh: () => Promise<void>
	/** Writes the waiting decisions before the server checks them. */
	readonly flush: () => Promise<void>
}

/** The app's background delete, the one *trash* row under Background jobs, for the *Library* screen and the grid (DELETE-005.25, DELETE-002.49). */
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
		run: context.api.run,
		restore: context.api.restore,
		flush: () => connected().flush(),
		wait: context.wait,
		now: context.now,
		permanentDelete: context.permanentDelete,
		protectedError: isOriginalsProtected,
		announce: context.announce,
		schedule: context.schedule,
		answered: (files) => connected().takeOut(files),
		restored: (fileIds, folders) => connected().restored(fileIds, folders),
		ended: () => {
			connected().ended()
			refresh()
		},
	})

	jobs.register(queue.job)

	/** Wraps the sidecar writes so a photo the run holds gets none: its files are on their way to the trash (DELETE-005.26). A flag is saved in Nextcloud and written at the next visit; any other change is answered as not written and told to `refused`. */
	function sparing<Writes extends SidecarWrites>(sidecars: Writes, refused: (failed: SidecarFailure[]) => void): Writes {
		const isHeld = (picture: Picture<ListingEntry>) => HELD.has(queue.markOf(memberIds(picture)))
		/** Writes the free pictures and refuses the held ones, but for their flags. */
		async function spared(pictures: readonly Picture<ListingEntry>[], fields: readonly DecisionField[] | null, write: (free: readonly Picture<ListingEntry>[]) => ReturnType<SidecarWrites['write']>) {
			const held = fields?.every((field) => FLAG_FIELDS.includes(field)) === true ? [] : pictures.filter(isHeld)
			const failed = held.map((picture): SidecarFailure => ({ picture, path: (picture.sidecars[0] ?? imageMember(picture)).path, reason: IN_TRASH_RUN }))
			const answer = await write(pictures.filter((picture) => !isHeld(picture)))
			// After the answer, as any failure: the step's own toast would cover an earlier one.
			if (failed.length > 0) {
				refused(failed)
			}
			return { ...answer, failed: [...answer.failed, ...failed] }
		}
		const writeNow = sidecars.writeNow
		return {
			...sidecars,
			write: (pictures, decisionOf, fields, ...rest) => spared(pictures, fields, (free) => sidecars.write(free, decisionOf, fields, ...rest)),
			writeNow: writeNow === undefined ? undefined : (pictures, decisionOf, fields, ...rest) => spared(pictures, fields, (free) => writeNow(free, decisionOf, fields, ...rest)),
			writeTags: (pictures, ...rest) => spared(pictures, null, (free) => sidecars.writeTags(free, ...rest)),
		}
	}

	/** Hands over the parts set up after the delete job. */
	function connect(next: AppDeleteJobParts) {
		parts = next
		fireAndLog(queue.adopt(), 'Could not take up the delete run')
	}

	return { ...queue, sparing, connect }
}
