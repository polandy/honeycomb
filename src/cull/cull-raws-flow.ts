// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RawChoice } from '../logic/cull-raws.ts'
import type { Decision } from '../logic/decision.ts'
import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { FolderMode, Picture } from '../logic/pairing.ts'
import type { FreshCheckResult } from '../shared/fresh-check-run.ts'

import { computed } from 'vue'
import { cullRaws, RAW_CHOICE } from '../logic/cull-raws.ts'
import { parseFileName } from '../logic/file-name.ts'
import { RAWS_FLOW } from '../logic/fresh-check.ts'
import { queuedCullRaw } from '../logic/grid-delete.ts'
import { rawFilesOf, rawRemoval } from '../logic/raw-removal.ts'
import { logger } from '../shared/logger.ts'
import { keepRawsFailedText, rawsSkippedText } from '../trash/raws-text.ts'

/** What the RAW choice of *Cull finished* needs of the page. */
export interface CullRawsContext {
	readonly pictures: () => readonly Picture<ListingEntry>[]
	readonly decisionOf: (picture: Picture<ListingEntry>) => Decision
	/** Writes the pending decisions, so the server's re-check reads them. */
	readonly flush: () => Promise<void>
	readonly check: (pictures: readonly Picture<ListingEntry>[], flow: typeof RAWS_FLOW) => Promise<FreshCheckResult>
	/** Appends the RAWs to the background delete job. */
	readonly start: (pictures: QueuedPicture[], names: ReadonlyMap<number, string>) => Promise<void>
	/** Where the pairs' members sit, which names the subfolders the JPEG may lie in. */
	readonly folderMode: () => FolderMode
	readonly keepRaws: (fileId: number) => Promise<unknown>
	/** Reads the folder rows again, so the done mark shows its kept RAWs. */
	readonly refresh: () => Promise<void>
	readonly toastError: (message: string) => void
}

/** The RAW section of *Cull finished*: its counts from the open cull and what each choice does once the folder is marked done (FOLDERS-008.26 to .30). */
export function useCullRaws(context: CullRawsContext) {
	const raws = computed(() => cullRaws(context.pictures(), context.decisionOf))

	/** Hands the RAWs of the pairs not marked Keep RAW to the delete job; the server checks Keep RAW again on each file (FOLDERS-008.34). */
	async function remove(): Promise<void> {
		await context.flush()
		const removable = rawRemoval(context.pictures(), context.decisionOf).removed
		if (removable.length === 0) {
			return
		}
		const { passed, skipped } = await context.check(removable, RAWS_FLOW)
		// A Keep RAW set while the check ran still wins here, before the server's own check.
		const taken = rawRemoval(passed, context.decisionOf).removed
		const queued = taken.map((picture) => queuedCullRaw(picture, context.folderMode())).filter((each) => each !== null)
		const names = new Map(taken.flatMap(rawFilesOf).map(({ entry }) => [entry.fileId, parseFileName(entry.path).name]))
		if (queued.length > 0) {
			await context.start(queued, names)
		}
		const left = skipped.length + (passed.length - taken.length)
		if (left > 0) {
			context.toastError(rawsSkippedText(left))
		}
	}

	/** Keeps every RAW on the folder's done mark, so it stays out of *RAWs to decide*. */
	async function keepAll(row: FolderRow): Promise<void> {
		try {
			await context.keepRaws(row.fileId)
		} catch (error) {
			logger.error('Could not keep the RAWs on the done mark', { error })
			context.toastError(keepRawsFailedText())
			return
		}
		await context.refresh()
	}

	/** Does what the choice says once the folder is done; no choice and *Decide later* do nothing. */
	async function apply(choice: RawChoice | null, row: FolderRow): Promise<void> {
		if (choice === RAW_CHOICE.remove) {
			await remove()
		} else if (choice === RAW_CHOICE.keep) {
			await keepAll(row)
		}
	}

	return { raws, apply }
}
