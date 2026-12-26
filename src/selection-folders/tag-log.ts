// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPreview } from './preview-model.ts'
import type { TagLogEntry, TagRun } from './selection-folders-api.ts'

import { TAGGED, TRASHED } from './tag-actions.ts'
import { tagPlan } from './tag-plan.ts'

/** What the page knows of step 1 besides the log. */
export interface Step1Misses {
	/** The originals whose tag failed in step 1. */
	readonly failed: ReadonlySet<number>
	/** The photos an error kept step 1 from handling, as `logKey`, also when the log names them already (SELFOLDERS-005.15). */
	readonly unreached: ReadonlySet<string>
}

/** Nothing failed and nothing was left out. */
export const NO_MISSES: Step1Misses = { failed: new Set(), unreached: new Set() }

/** What the page asks of the log, by folder and file. */
interface LogIndex {
	readonly tagged: ReadonlySet<string>
	readonly handled: ReadonlySet<string>
	/** The place in the log of each folder's last row of step 1 and of step 2. */
	readonly lastHandled: ReadonlyMap<number, number>
	readonly lastTrashed: ReadonlyMap<number, number>
}

const indexes = new WeakMap<TagRun, LogIndex>()
const NO_LOG: LogIndex = { tagged: new Set(), handled: new Set(), lastHandled: new Map(), lastTrashed: new Map() }

/** The key of a photo tagged for a folder. */
export const logKey = (folderId: number, fileId: number) => `${folderId}:${fileId}`

/** The index of the open rows, built once per log. */
function indexOf(log: TagRun | null): LogIndex {
	if (log === null) {
		return NO_LOG
	}
	const known = indexes.get(log)
	if (known !== undefined) {
		return known
	}
	const tagged = new Set<string>()
	const handled = new Set<string>()
	const lastHandled = new Map<number, number>()
	const lastTrashed = new Map<number, number>()
	log.entries.forEach((entry, at) => {
		if (entry.removedAt !== null) {
			return
		}
		if (entry.action === TRASHED) {
			lastTrashed.set(entry.folderId, at)
			return
		}
		lastHandled.set(entry.folderId, at)
		handled.add(logKey(entry.folderId, entry.fileId))
		if (entry.action === TAGGED) {
			tagged.add(logKey(entry.folderId, entry.fileId))
		}
	})
	const index = { tagged, handled, lastHandled, lastTrashed }
	indexes.set(log, index)
	return index
}

/** The photos with a tag entry that is not removed, of any run, as `logKey` (SELFOLDERS-005.13). */
export const openTags = (log: TagRun | null): ReadonlySet<string> => indexOf(log).tagged

/** The photos step 1 tagged or left as they were, as `logKey`. */
export const handledPhotos = (log: TagRun | null): ReadonlySet<string> => indexOf(log).handled

/** Whether step 2 moved a copy out of the folder after step 1 last wrote for it. */
export function trashedSinceTagged(log: TagRun | null, folderId: number): boolean {
	const { lastHandled, lastTrashed } = indexOf(log)
	const trashed = lastTrashed.get(folderId)
	return trashed !== undefined && trashed > (lastHandled.get(folderId) ?? -1)
}

/** Whether step 2 ever moved a copy out of the folder. */
export const everTrashed = (log: TagRun | null, folderId: number): boolean => indexOf(log).lastTrashed.has(folderId)

/** The photos step 1 has for the folder, ticked or not. */
const targetsOf = (preview: FolderPreview) => tagPlan([{ ...preview, folder: { ...preview.folder, included: true } }]).targets

/** Whether step 1 has nothing to do for the folder: it is empty, or every pair is excluded. */
export const nothingToTag = (preview: FolderPreview): boolean => targetsOf(preview).length === 0

/** Whether step 1 ended for the folder: every photo it names was tagged, left as it was or failed, and none is behind an error (SELFOLDERS-005.1, 005.15). */
export function step1Ended(preview: FolderPreview, log: TagRun | null, { failed, unreached }: Step1Misses = NO_MISSES): boolean {
	const targets = targetsOf(preview)
	const handled = handledPhotos(log)
	return targets.length === 0
		? indexOf(log).lastHandled.has(preview.folder.folderId)
		: targets.every((target) => {
				const key = logKey(target.folderId, target.fileId)
				return !unreached.has(key) && (handled.has(key) || failed.has(target.fileId))
			})
}

/** The log with the rows the server just recorded, under the run that recorded them. */
export function withRecorded(log: TagRun | null, answer: TagRun): TagRun {
	return { ...answer, entries: [...(log?.entries ?? []), ...answer.entries] }
}

/** The log without the tag entries the server just marked removed. */
export function withoutRemoved(log: TagRun | null, answer: TagRun): TagRun {
	const removed = new Set(answer.entries.map((entry) => logKey(entry.folderId, entry.fileId)))
	const stays = (entry: TagLogEntry) => entry.action !== TAGGED || !removed.has(logKey(entry.folderId, entry.fileId))
	return { ...answer, entries: (log?.entries ?? []).filter(stays) }
}
