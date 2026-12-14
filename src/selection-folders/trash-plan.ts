// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { TagRun, TrashFile, TrashRequestPair } from './selection-folders-api.ts'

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
}

/** The copies step 2 sends and the lines of its confirm. */
export interface TrashPlan {
	readonly pairs: readonly TrashPair[]
	readonly lines: TrashLines
}

const TAGGED = 'tagged'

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

/** The identical and re-encoded copies of the ticked folders, not excluded, whose original the run logged for the folder and did not fail in step 1 (SELFOLDERS-005 *Unlocking*). */
export function trashPlan(folders: readonly FolderPreview[], run: TagRun | null, failed: ReadonlySet<number> = new Set()): TrashPlan {
	const logged = new Set((run?.entries ?? []).filter((entry) => entry.action === TAGGED && entry.removedAt === null).map((entry) => `${entry.folderId}:${entry.fileId}`))
	const pairs: TrashPair[] = []
	const lines = { identical: 0, reEncoded: 0, edited: 0, dngOnly: 0, noOriginal: 0 }
	for (const preview of folders.filter((one) => one.folder.included)) {
		for (const verdict of preview.verdicts.filter((one) => !one.facts.excluded)) {
			const copyClass = verdict.copyClass
			if (copyClass === 'edited' || copyClass === 'dng-only' || copyClass === 'no-original') {
				lines[copyClass === 'edited' ? 'edited' : copyClass === 'dng-only' ? 'dngOnly' : 'noOriginal'] += 1
				continue
			}
			const original = verdict.original?.fileId
			const pair = original === undefined || failed.has(original) || !logged.has(`${preview.folder.folderId}:${original}`) ? null : pairOf(verdict, copyClass)
			if (pair !== null) {
				pairs.push(pair)
				lines[copyClass === 'identical' ? 'identical' : 'reEncoded'] += 1
			}
		}
	}
	return { pairs, lines }
}

/** Whether step 2 may start: step 1 ended over every ticked folder and nothing runs (SELFOLDERS-005.1). */
export function step2Unlocked(folders: readonly FolderPreview[], run: TagRun | null, busy: boolean): boolean {
	const ticked = folders.filter((preview) => preview.folder.included).map((preview) => preview.folder.folderId)
	return !busy && run !== null && ticked.length > 0 && ticked.every((folderId) => run.folders.includes(folderId))
}
