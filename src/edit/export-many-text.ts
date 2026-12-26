// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportFailure } from '../api/index.ts'
import type { SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { SkipReason } from './paste-edit.ts'

import { EXPORT_FAILURE, ExportError } from '../api/index.ts'
import { ExportMetadataError } from '../logic/edit/export-metadata.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { stoppedText } from '../shared/feedback-text.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { doneText, withLeftText } from './copy-text.ts'
import { ExportRenderError } from './export-render.ts'
import { EXPORT_LOAD, ExportLoadError } from './export-source.ts'
import { shownPath } from './export-text.ts'
import { EditingUnavailableError } from './webgl-support.ts'

/** Thrown when the saved edit of a photo could not be read. */
export class EditNotReadError extends Error {
	constructor(readonly reason: SidecarFailureReason) {
		super(`The edit of the photo to export was not read: ${reason}.`)
	}
}

const offlineText = () => t('honeycomb', 'No connection')
const notLoadedText = () => t('honeycomb', 'The photo could not be loaded')
const notStoredText = () => t('honeycomb', 'The server could not save the copy')

const LOAD_REASONS: Readonly<Record<ExportLoadError['reason'], () => string>> = {
	[EXPORT_LOAD.OFFLINE]: offlineText,
	[EXPORT_LOAD.NOT_LOADED]: notLoadedText,
	[EXPORT_LOAD.NOT_DECODED]: () => t('honeycomb', 'This browser cannot open the photo'),
	[EXPORT_LOAD.NO_DOWNLOAD]: () => t('honeycomb', 'The photo is in a share without download, or it is gone'),
}

const STORE_REASONS: Readonly<Record<ExportFailure, () => string>> = {
	'folder-not-found': () => t('honeycomb', 'The folder is gone'),
	'folder-not-writable': () => t('honeycomb', 'You may not save files in this folder'),
	name: () => t('honeycomb', 'The server does not allow this name'),
	'too-large': () => t('honeycomb', 'The copy is too large for your server'),
	quota: () => t('honeycomb', 'Your storage is full'),
	request: notStoredText,
	'not-a-jpeg': notStoredText,
	'pairs-with-raw': () => t('honeycomb', 'The copy would pair with a RAW of the same name'),
	storage: notStoredText,
	aborted: notStoredText,
	offline: offlineText,
	unconfirmed: () => t('honeycomb', 'The server did not answer. The copy may be in the folder already'),
}

/** The refusals every further photo would meet too. */
const ENDING_REFUSALS: ReadonlySet<ExportFailure> = new Set([EXPORT_FAILURE.FOLDER_NOT_FOUND, EXPORT_FAILURE.FOLDER_NOT_WRITABLE, EXPORT_FAILURE.QUOTA, EXPORT_FAILURE.OFFLINE, EXPORT_FAILURE.UNCONFIRMED])

/** Whether the error ends the run, as no further photo could be exported either. */
export function endsRun(error: unknown): boolean {
	if (error instanceof ExportError) {
		return ENDING_REFUSALS.has(error.reason)
	}
	if (error instanceof ExportLoadError) {
		return error.reason === EXPORT_LOAD.OFFLINE
	}
	return error instanceof EditingUnavailableError || (error instanceof EditNotReadError ? error.reason === UNREACHABLE : isUnanswered(error))
}

/** Why a photo of the run has no copy, in the user's words. */
export function manyFailureText(error: unknown): string {
	if (error instanceof ExportError) {
		return STORE_REASONS[error.reason]()
	}
	if (error instanceof ExportLoadError) {
		return LOAD_REASONS[error.reason]()
	}
	if (error instanceof EditNotReadError) {
		return error.reason === UNREACHABLE ? offlineText() : sidecarFailureReason(error.reason)
	}
	if (error instanceof ExportMetadataError) {
		return t('honeycomb', 'The photo\'s file is damaged')
	}
	if (error instanceof ExportRenderError) {
		return t('honeycomb', 'This device could not create the copy')
	}
	if (error instanceof EditingUnavailableError) {
		return t('honeycomb', 'Export is not available in this browser')
	}
	return isUnanswered(error) ? offlineText() : notLoadedText()
}

const LEFT_OUT: Readonly<Record<SkipReason, (count: number) => string>> = {
	video: (count) => n('honeycomb', '{count} video', '{count} videos', count, { count: formatNumber(count) }),
	readOnly: (count) => n('honeycomb', '{count} read-only photo', '{count} read-only photos', count, { count: formatNumber(count) }),
	noSidecar: (count) => n('honeycomb', '{count} photo in Immich', '{count} photos in Immich', count, { count: formatNumber(count) }),
}

/** What a run would export: "12 photos, 2 videos are left out." (EDIT-008.16). */
export function selectionText(photos: number, reasons: readonly SkipReason[]): string {
	const taken = n('honeycomb', '{count} photo', '{count} photos', photos, { count: formatNumber(photos) })
	const kinds = [...new Set(reasons)].map((reason) => LEFT_OUT[reason](reasons.filter((each) => each === reason).length))
	if (kinds.length === 0) {
		return taken
	}
	const names = kinds.reduce((before, kind) => t('honeycomb', '{before} and {kind}', { before, kind }))
	return n('honeycomb', '{photos}, {names} is left out.', '{photos}, {names} are left out.', reasons.length, { photos: taken, names })
}

/** What the dialog for several photos makes and what it leaves alone. */
export function manyLeadText(): string {
	return t('honeycomb', 'A new JPEG of each photo with its edit applied. The originals and their sidecars stay as they are.')
}

/** The hyphen an ending starts with, and the same with a word joiner, after which no line breaks. */
const ENDING_HYPHEN = / -/g
const UNBROKEN_HYPHEN = ' -\u2060'

/** The names of the copies, which the dialog for several photos does not ask for. */
export function manyNamesText(): string {
	return t('honeycomb', 'Names: the photo\'s name with -edited or -export.').replace(ENDING_HYPHEN, UNBROKEN_HYPHEN)
}

/** Why a second run does not start. */
export function exportRunningText(): string {
	return t('honeycomb', 'An export is already running.')
}

/** Why no selected picture can be exported. */
export function noneExportableText(): string {
	return t('honeycomb', 'None of the selected photos can be exported')
}

/** What the strip says while the photos are exported. */
export function exportingText(): string {
	return t('honeycomb', 'Exporting photos…')
}

interface Counts {
	readonly done: number
	readonly written: number
	readonly total: number
}

/** How far a run is and the photo it is at: "3 of 11 photos · IMG_4". */
export function runningText({ done, total }: Counts, name: string): string {
	return t('honeycomb', '{counts} · {name}', { counts: doneText(done, total), name })
}

/** "Exported 11 photos to Prints", and with a photo that has no copy "Exported 9 of 11 photos to Prints". */
export function exportedManyText({ written, total }: Counts, folder: string): string {
	const facts = { done: formatNumber(written), count: formatNumber(total), folder: shownPath(folder) }
	return written === total
		? n('honeycomb', 'Exported {count} photo to {folder}', 'Exported {count} photos to {folder}', total, facts)
		: n('honeycomb', 'Exported {done} of {count} photo to {folder}', 'Exported {done} of {count} photos to {folder}', total, facts)
}

/** "Stopped: exported 2 of 3 photos to Prints". */
export function stoppedManyText({ written, total }: Counts, folder: string): string {
	return stoppedText(n('honeycomb', 'exported {done} of {count} photo to {folder}', 'exported {done} of {count} photos to {folder}', total, { done: formatNumber(written), count: formatNumber(total), folder: shownPath(folder) }))
}

/** The title of a run without a copy. */
export function noneExportedText(): string {
	return t('honeycomb', 'Could not export the photos')
}

/** What a run did: "9 exported, 1 skipped, 2 failed, 3 not tried". */
export function manyOutcomeText(written: number, skipped: number, failed: number, left: number): string {
	const told = withLeftText(t('honeycomb', '{count} exported', { count: formatNumber(written) }), skipped, failed)
	return left === 0 ? told : t('honeycomb', '{told}, {count} not tried', { told, count: formatNumber(left) })
}

/** The copies by the names the server gave them, empty without one. */
export function copiesText(names: readonly string[]): string {
	return names.length === 0 ? '' : t('honeycomb', 'Exported: {names}.', { names: names.join(', ') })
}

/** A photo without a copy, by name, with the reason. */
export function manyFailedText(name: string, reason: string): string {
	return t('honeycomb', '{name}: {reason}', { name, reason })
}

/** What *Try again* does after a run, and that the run ended before its last photo. */
export function tryAgainText(isEnded: boolean, left: number): string {
	const again = t('honeycomb', 'Try again exports only the photos without a copy.')
	return isEnded && left > 0 ? t('honeycomb', 'The export ended early, as the other photos would fail too. {again}', { again }) : again
}

/** What the strip says while an undo runs. */
export function undoingText(): string {
	return t('honeycomb', 'Moving the copies to the trash bin…')
}

/** "1 of 3 copies", how far an undo is. */
export function copiesDoneText(done: number, total: number): string {
	return n('honeycomb', '{done} of {count} copy', '{done} of {count} copies', total, { done: formatNumber(done), count: formatNumber(total) })
}

/** How an undo ended. */
export function undoneText(gone: number, total: number): string {
	return gone === total
		? n('honeycomb', 'Moved {count} copy to the trash bin', 'Moved {count} copies to the trash bin', total, { count: formatNumber(total) })
		: n('honeycomb', 'Moved {done} of {count} copy to the trash bin', 'Moved {done} of {count} copies to the trash bin', total, { done: formatNumber(gone), count: formatNumber(total) })
}

/** What *Undo* does after one that left copies. */
export function undoAgainText(): string {
	return t('honeycomb', 'Undo goes on with the copies that stayed.')
}
