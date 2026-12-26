// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { TagRun, TrashFile, TrashRequestPair } from './selection-folders-api.ts'

import { logKey, NONE_FAILED, nothingToTag, openTags, step1Ended } from './tag-log.ts'

/** One copy step 2 sends, with what the job and its report need. */
export interface TrashPair extends TrashRequestPair {
	readonly folderId: number
	readonly copyId: number
	/** The copy's lead photo, named in the report. */
	readonly path: string
	readonly copyClass: 'identical' | 're-encoded'
}

/** The counts of the confirm: what moves per class and what stays (SELFOLDERS-005 *Confirm*). */
export interface TrashLines {
	readonly identical: number
	readonly reEncoded: number
	readonly edited: number
	readonly dngOnly: number
	readonly noOriginal: number
	/** Unedited copies whose original has no tag of step 1, or one the server cannot check. */
	readonly heldBack: number
}

/** What step 2 asks of step 1 besides the log. */
export interface Step1Facts {
	/** The originals whose tag failed in step 1. */
	readonly failed: ReadonlySet<number>
	/** Whether the server finds the photo's sidecar when it checks the copy (SELFOLDERS-005.14). */
	readonly checkable: (path: string) => boolean
}

/** Nothing failed and every original can be checked. */
export const NO_FACTS: Step1Facts = { failed: NONE_FAILED, checkable: () => true }

/** The copies step 2 sends and the lines of its confirm. */
export interface TrashPlan {
	readonly pairs: readonly TrashPair[]
	readonly lines: TrashLines
}

/** The file at the etag the scan listed it; null without one, so it is not sent. */
function sentFile(member: { readonly fileId: number, readonly etag?: string }): TrashFile | null {
	return member.etag === undefined ? null : { fileId: member.fileId, etag: member.etag }
}

/** The request pair of a trashable verdict, null when a file has no etag. */
function pairOf(verdict: CopyVerdict, copyClass: TrashPair['copyClass']): TrashPair | null {
	const files = [...verdict.facts.members.map(sentFile), ...(verdict.facts.sidecars ?? [])]
	const copy = files.filter((file): file is TrashFile => file !== null)
	const original = verdict.original === null ? null : sentFile(verdict.original)
	const lead = verdict.facts.members[0]
	if (original === null || lead === undefined || copy.length !== files.length) {
		return null
	}
	return { folderId: verdict.facts.folderId, copyId: verdict.facts.fileId, path: lead.path, copyClass, copy, original }
}

/** The identical and re-encoded copies of the ticked folders, not excluded, whose original has an open tag entry of any run for the folder and did not fail in step 1 (SELFOLDERS-005 *Unlocking*). */
export function trashPlan(folders: readonly FolderPreview[], log: TagRun | null, { failed, checkable }: Step1Facts = NO_FACTS): TrashPlan {
	const tagged = openTags(log)
	const pairs: TrashPair[] = []
	const lines = { identical: 0, reEncoded: 0, edited: 0, dngOnly: 0, noOriginal: 0, heldBack: 0 }
	for (const preview of folders.filter((one) => one.folder.included)) {
		for (const verdict of preview.verdicts.filter((one) => !one.facts.excluded)) {
			const copyClass = verdict.copyClass
			if (copyClass === 'edited' || copyClass === 'dng-only' || copyClass === 'no-original') {
				lines[copyClass === 'edited' ? 'edited' : copyClass === 'dng-only' ? 'dngOnly' : 'noOriginal'] += 1
				continue
			}
			const original = verdict.original
			const ready = original !== null && !failed.has(original.fileId) && checkable(original.path) && tagged.has(logKey(preview.folder.folderId, original.fileId))
			const pair = ready ? pairOf(verdict, copyClass) : null
			if (pair !== null) {
				pairs.push(pair)
			}
			lines[pair === null ? 'heldBack' : copyClass === 'identical' ? 'identical' : 'reEncoded'] += 1
		}
	}
	return { pairs, lines }
}

/** Whether step 2 may start: step 1 ended for every ticked folder it has photos for, and nothing runs (SELFOLDERS-005.1). */
export function step2Unlocked(folders: readonly FolderPreview[], log: TagRun | null, busy: boolean, failed: ReadonlySet<number> = NONE_FAILED): boolean {
	const ticked = folders.filter((preview) => preview.folder.included)
	return !busy && ticked.some((preview) => step1Ended(preview, log, failed)) && ticked.every((preview) => nothingToTag(preview) || step1Ended(preview, log, failed))
}
