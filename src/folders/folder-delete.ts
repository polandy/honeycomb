// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { FolderContentsCount } from '../api/folder-trash-wire.ts'

import { isRecord } from '../api/core.ts'
import { RESTORE_RESULT, TRASH_RESULT } from '../api/folder-trash-wire.ts'
import { factsText } from '../shared/feedback-text.ts'
import { formatFileSize } from '../shared/l10n.ts'
import { confirmLabelText, countingText, inPairsText, libraryRootReasonText, nothingInItText, notPermittedReasonText, othersPartText, OUTCOME_TEXTS, photosPartText, pickedText, restorableText, restoreConflictText, restoredText, restoreFailedText, sharesText, sidecarsPartText, subfoldersPartText, tickSharesText } from './folder-delete-text.ts'

/** The delete bit of a Nextcloud permission mask. */
const PERMISSION_DELETE = 8

export type { FolderContentsCount }

/** The states of *Delete folder…* in a folder's menu (DELETE-007.1). */
const ENTRY_STATE = { HIDDEN: 'hidden', ENABLED: 'enabled', DISABLED: 'disabled' } as const

/** The state of *Delete folder…* in a folder's menu (DELETE-007.1). */
export type DeleteEntry = { readonly state: typeof ENTRY_STATE.HIDDEN } | { readonly state: typeof ENTRY_STATE.ENABLED } | { readonly state: typeof ENTRY_STATE.DISABLED, readonly reason: string }

/** The wire codes of `POST …/folders/{id}/trash`, and `failed` for any other answer (ADR 0118). */
export type FolderTrashOutcome = keyof typeof OUTCOME_TEXTS

/** The answer's code when it names an outcome, else null. */
const outcomeCode = (code: unknown): FolderTrashOutcome | null => (typeof code === 'string' && Object.hasOwn(OUTCOME_TEXTS, code) ? (code as FolderTrashOutcome) : null) // cast: hasOwn checked the key

/** The path without a trailing slash. */
const trimmed = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

/** The entry's state: hidden while the originals are protected, disabled for a library root or without the delete permission; `permissions` null for a level without a row, which the server checks. */
export function deleteEntry(folder: { readonly path: string, readonly permissions: number | null }, roots: readonly string[], originalsProtected: boolean): DeleteEntry {
	if (originalsProtected) {
		return { state: ENTRY_STATE.HIDDEN }
	}
	if (roots.some((root) => trimmed(root) === trimmed(folder.path))) {
		return { state: ENTRY_STATE.DISABLED, reason: libraryRootReasonText() }
	}
	if (folder.permissions !== null && (folder.permissions & PERMISSION_DELETE) === 0) {
		return { state: ENTRY_STATE.DISABLED, reason: notPermittedReasonText() }
	}
	return { state: ENTRY_STATE.ENABLED }
}

/** The confirm button: its label naming the photos, and why it waits (the count, a missing tick), null when it may be pressed (DELETE-007.2, .3). */
export function confirmButton(counts: FolderContentsCount | null, sharesTicked: boolean): { label: string, reason: string | null } {
	const label = confirmLabelText(counts?.photos ?? 0)
	if (counts === null) {
		return { label, reason: countingText() }
	}
	return { label, reason: counts.shares > 0 && !sharesTicked ? tickSharesText() : null }
}

/** The confirm's lines: what is in the folder and its size, the picked photos, the shares that end, the way back (DELETE-007.2, .3). */
export function contentsLines(counts: FolderContentsCount): string[] {
	const photos = counts.photos === 0 ? [] : [counts.pairs === 0 ? photosPartText(counts.photos) : inPairsText(photosPartText(counts.photos), counts.pairs)]
	const parts = [
		...photos,
		...(counts.sidecars === 0 ? [] : [sidecarsPartText(counts.sidecars)]),
		...(counts.others === 0 ? [] : [othersPartText(counts.others)]),
		...(counts.subfolders === 0 ? [] : [subfoldersPartText(counts.subfolders)]),
	]
	return [
		parts.length === 0 ? nothingInItText() : factsText(...parts, formatFileSize(counts.bytes)),
		...(counts.picked === 0 ? [] : [pickedText(counts.picked)]),
		...(counts.shares === 0 ? [] : [sharesText(counts.shares)]),
		restorableText(),
	]
}

/** The outcome of an answer by its body's `result` or `error`; any other answer is `failed`. */
export function outcomeOf(status: number, body: unknown): { outcome: FolderTrashOutcome, stayed: string[] } {
	const code = outcomeCode(isRecord(body) ? (body.result ?? body.error) : null)
	const done = code === TRASH_RESULT.TRASHED || code === TRASH_RESULT.PARTIAL
	const outcome = code !== null && (status < 300) === done ? code : TRASH_RESULT.FAILED
	const stayed = outcome === TRASH_RESULT.PARTIAL && isRecord(body) && Array.isArray(body.stayed) ? body.stayed.filter((path): path is string => typeof path === 'string') : []
	return { outcome, stayed }
}

/** The toast of an outcome, naming the folder and, for a partial one, the files that stayed (DELETE-007.4, .6, .7). */
export function outcomeText(outcome: FolderTrashOutcome, name: string, stayed: number): string {
	return outcome === TRASH_RESULT.PARTIAL ? OUTCOME_TEXTS.partial(name, stayed) : OUTCOME_TEXTS[outcome](name)
}

/** The code of a restore's answer: `restored`, the refusal's `error`, else `failed`. */
export function restoreCodeOf(status: number, body: unknown): string {
	if (status < 300) {
		return RESTORE_RESULT.RESTORED
	}
	return isRecord(body) && typeof body.error === 'string' ? body.error : RESTORE_RESULT.FAILED
}

/** The toast after *Restore*, by the answer's code (DELETE-007.5). */
export function restoreText(code: string, name: string): string {
	if (code === RESTORE_RESULT.RESTORED) {
		return restoredText(name)
	}
	return code === RESTORE_RESULT.CONFLICT ? restoreConflictText(name) : restoreFailedText(name)
}
