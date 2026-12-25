// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { offeredSizes } from '../logic/edit/export-size.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { SidecarFailureReason } from '../logic/sidecar-sync.ts'

import { ExportMetadataError } from '../logic/edit/export-metadata.ts'
import { exportNameError } from '../logic/edit/export-name.ts'
import { EXPORT_QUALITIES } from '../logic/edit/export-size.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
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

/** The ending every copy has. */
export const EXPORT_ENDING = '.jpg'

const LOAD_FAILURES: Readonly<Record<ExportLoadError['reason'], () => string>> = {
	[EXPORT_LOAD.OFFLINE]: () => t('honeycomb', 'No connection. Nothing was exported.'),
	[EXPORT_LOAD.NOT_LOADED]: () => t('honeycomb', 'This photo could not be loaded. Nothing was exported.'),
	[EXPORT_LOAD.NOT_DECODED]: () => t('honeycomb', 'This browser cannot open the photo. Nothing was exported.'),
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
