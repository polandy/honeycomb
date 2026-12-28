// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportFailure } from '../api/index.ts'
import type { offeredSizes } from '../logic/edit/export-size.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { SidecarFailureReason } from '../logic/sidecar-sync.ts'

import { EXPORT_FAILURE, ExportError } from '../api/index.ts'
import { ExportMetadataError } from '../logic/edit/export-metadata.ts'
import { exportNameError } from '../logic/edit/export-name.ts'
import { EXPORT_QUALITIES } from '../logic/edit/export-size.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { stoppedText } from '../shared/feedback-text.ts'
import { formatFileSize, t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { ExportRenderError } from './export-render.ts'
import { EXPORT_LOAD, ExportLoadError } from './export-source.ts'
import { EditingUnavailableError } from './webgl-support.ts'

type SizeId = ReturnType<typeof offeredSizes>[number]['id']
type QualityId = keyof typeof EXPORT_QUALITIES

const ORIGINAL: SizeId = 'original'
const FORBIDDEN_CHARACTER = /[/\\:*?"<>|]/
const FIRST_DOT = /^\./
const LAST_DOT_OR_SPACE = /[. ]$/
const FORMAT = 'JPEG'
const SEPARATOR = ' · '
const ROOT = '/'

/** The longest file name the note shows whole, and the characters a longer one keeps at each end, so two fit a phone. */
const NOTE_NAME = { LONGEST: 28, START: 9, END: 13 } as const

/** The ending every copy has. */
export const EXPORT_ENDING = '.jpg'

const LOAD_FAILURES: Readonly<Record<ExportLoadError['reason'], () => string>> = {
	[EXPORT_LOAD.OFFLINE]: () => t('honeycomb', 'No connection. Nothing was exported.'),
	[EXPORT_LOAD.NOT_LOADED]: () => t('honeycomb', 'This photo could not be loaded. Nothing was exported.'),
	[EXPORT_LOAD.NOT_DECODED]: () => t('honeycomb', 'This browser cannot open the photo. Nothing was exported.'),
	[EXPORT_LOAD.NO_DOWNLOAD]: () => t('honeycomb', 'This photo is in a share without download, or it is gone. Nothing was exported.'),
}

const QUALITY_WORDS: Readonly<Record<QualityId, () => string>> = {
	best: () => t('honeycomb', 'Best'),
	high: () => t('honeycomb', 'High'),
	small: () => t('honeycomb', 'Small'),
}

/** The action, on its button, in the menus and over the dialog. */
export function exportText(): string {
	return t('honeycomb', 'Export')
}

/** What the action does, on its tooltip. */
export function exportTip(): string {
	return t('honeycomb', 'Export a copy')
}

/** What the dialog makes and what it leaves alone. */
export function exportLeadText(name: string, hasEdit: boolean): string {
	return hasEdit
		? t('honeycomb', 'A new JPEG of {name} with the edit applied. The original and its sidecar stay as they are.', { name })
		: t('honeycomb', 'A new JPEG of {name}. The original and its sidecar stay as they are.', { name })
}

/** The word of a size. */
export function sizeLabel(id: SizeId): string {
	return id === ORIGINAL ? t('honeycomb', 'Original') : t('honeycomb', '{edge} px', { edge: id })
}

/** What a size means. */
export function sizeTip(id: SizeId): string {
	return id === ORIGINAL ? t('honeycomb', 'As large as the photo') : t('honeycomb', '{edge} px on the long edge', { edge: id })
}

/** The target that hands the copy to the browser, and the action with it. */
export function downloadText(): string {
	return t('honeycomb', 'Download')
}

/** The target in the user's files. */
export function nextcloudFolderText(): string {
	return t('honeycomb', 'Nextcloud folder')
}

/** A path as it is shown: from the user's files on, without its first slash. */
export function shownPath(path: string): string {
	return path === ROOT ? path : path.slice(ROOT.length)
}

/** A file name for the note; a long one loses its middle, as its end has the counter. */
function noteName(name: string): string {
	const characters = [...name + EXPORT_ENDING]
	return characters.length <= NOTE_NAME.LONGEST
		? characters.join('')
		: `${characters.slice(0, NOTE_NAME.START).join('')}…${characters.slice(-NOTE_NAME.END).join('')}`
}

/** What becomes of a name the folder holds already; both without the ending (EDIT-008.5). */
export function takenNameText(name: string, free: string): string {
	return t('honeycomb', '{name} is already there. The copy is saved as {free}.', { name: noteName(name), free: noteName(free) })
}

/** Why the name of a RAW is refused; without the ending (EDIT-008.18). */
export function nameOfRawText(name: string): string {
	return t('honeycomb', '{name} would pair with the RAW of that name. Choose another name.', { name: noteName(name) })
}

/** What a quality gives. */
export function qualityTip(id: QualityId): string {
	return t('honeycomb', 'JPEG quality {quality}', { quality: String(EXPORT_QUALITIES[id]) })
}

/** The word of a quality. */
export function qualityLabel(id: QualityId): string {
	return QUALITY_WORDS[id]()
}

/** The copy as far as it is known: "JPEG · 2560 × 1707 px · 1.2 MB" (EDIT-008.3). */
export function summaryText({ size, bytes }: { readonly size: Size | null, readonly bytes: number | null }): string {
	return [
		FORMAT,
		...(size === null ? [] : [t('honeycomb', '{width} × {height} px', { width: String(size.width), height: String(size.height) })]),
		...(bytes === null ? [] : [formatFileSize(bytes)]),
	].join(SEPARATOR)
}

/** What the summary says while the original is on its way. */
export function loadingOriginalText(): string {
	return t('honeycomb', 'Loading the original…')
}

/** What the summary says while the copy is made. */
export function renderingText(): string {
	return t('honeycomb', 'Rendering…')
}

/** What the summary says while the copy is sent. */
export function uploadingText(): string {
	return t('honeycomb', 'Uploading…')
}

/** What the summary says once everything is sent and the server stores it. */
export function savingCopyText(): string {
	return t('honeycomb', 'Saving the copy…')
}

/** The toast once the copy is in the folder (EDIT-008.11). */
export function exportedText(path: string): string {
	return t('honeycomb', 'Exported to {path}', { path: shownPath(path) })
}

/** The toast once *Stop* ended the upload (EDIT-008.12). */
export function exportStoppedText(): string {
	return stoppedText(t('honeycomb', 'nothing was exported'))
}

const UNDO_ENDS: Readonly<Record<string, (name: string) => string>> = {
	trashed: (name) => t('honeycomb', '{name} moved to the trash bin', { name }),
	changed: (name) => t('honeycomb', '{name} was changed after the export, so it stays.', { name }),
	notFound: (name) => t('honeycomb', '{name} is no longer there.', { name }),
	noTrashBin: (name) => t('honeycomb', 'The trash bin would not keep {name}, so it stays.', { name }),
}

/** How *Undo* of an export ended, by the trash's result for the copy. */
export function exportUndoneText(result: string, name: string): string {
	return UNDO_ENDS[result]?.(name) ?? t('honeycomb', 'Could not undo the export. {name} stays.', { name })
}

/** The toast once the browser has the file (EDIT-008.13). */
export function exportStartedText(name: string): string {
	return t('honeycomb', 'Download started: {name}', { name })
}

/** What a refused character is, or where it stands. */
function characterText(name: string): string {
	if (FORBIDDEN_CHARACTER.test(name)) {
		return t('honeycomb', 'A name cannot contain / \\ : * ? " < > |')
	}
	if (FIRST_DOT.test(name)) {
		return t('honeycomb', 'A name cannot start with a dot.')
	}
	return LAST_DOT_OR_SPACE.test(name) ? t('honeycomb', 'A name cannot end with a dot or a space.') : t('honeycomb', 'A name cannot contain control characters.')
}

const NAME_PROBLEMS: Readonly<Record<NonNullable<ReturnType<typeof exportNameError>>, (name: string) => string>> = {
	empty: () => t('honeycomb', 'Enter a name.'),
	'too-long': () => t('honeycomb', 'The name is too long.'),
	character: characterText,
}

/** What is wrong with a typed name, null when it can be used (EDIT-008.6). */
export function nameProblemText(name: string): string | null {
	const error = exportNameError(name)
	return error === null ? null : NAME_PROBLEMS[error](name)
}

/** Why the edit of the photo could not be read. */
export function editNotReadText(reason: SidecarFailureReason): string {
	return reason === UNREACHABLE
		? LOAD_FAILURES[EXPORT_LOAD.OFFLINE]()
		: t('honeycomb', '{reason}. Nothing was exported.', { reason: sidecarFailureReason(reason) })
}

const notStoredText = () => t('honeycomb', 'The server could not save the copy. Nothing was exported.')

const STORE_FAILURES: Readonly<Record<Exclude<ExportFailure, typeof EXPORT_FAILURE.ABORTED>, () => string>> = {
	'folder-not-found': () => t('honeycomb', 'The folder is gone. Nothing was exported. Choose another folder.'),
	'folder-not-writable': () => t('honeycomb', 'You may not save files in this folder. Nothing was exported. Choose another folder.'),
	name: () => t('honeycomb', 'The server does not allow this name. Nothing was exported. Choose another name.'),
	'too-large': () => t('honeycomb', 'This copy is too large for your server. Choose a smaller size or quality.'),
	quota: () => t('honeycomb', 'Your storage is full. Nothing was exported.'),
	request: notStoredText,
	'not-a-jpeg': notStoredText,
	'pairs-with-raw': () => t('honeycomb', 'The copy would pair with a RAW of the same name. Nothing was exported. Choose another name.'),
	storage: notStoredText,
	offline: LOAD_FAILURES[EXPORT_LOAD.OFFLINE],
	unconfirmed: () => t('honeycomb', 'The server did not answer. The copy may be in the folder already.'),
}

/** Why the copy is not in the folder, in the user's words (EDIT-008.14). */
export function storeFailureText(error: unknown): string {
	return error instanceof ExportError && error.reason !== EXPORT_FAILURE.ABORTED ? STORE_FAILURES[error.reason]() : notStoredText()
}

/** Why there is no copy, in the user's words. */
export function exportFailureText(error: unknown): string {
	if (error instanceof ExportLoadError) {
		return LOAD_FAILURES[error.reason]()
	}
	if (error instanceof ExportMetadataError) {
		return t('honeycomb', 'The photo\'s file is damaged. Nothing was exported.')
	}
	if (error instanceof ExportRenderError) {
		return t('honeycomb', 'This device could not create the copy. Nothing was exported. Choose a smaller size.')
	}
	if (error instanceof EditingUnavailableError) {
		return t('honeycomb', 'Export is not available in this browser.')
	}
	return LOAD_FAILURES[isUnanswered(error) ? EXPORT_LOAD.OFFLINE : EXPORT_LOAD.NOT_LOADED]()
}
