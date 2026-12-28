// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportedFile } from '../api/index.ts'

import { TrashBinOffError, trashPictures } from '../api/index.ts'
import { logger } from '../shared/logger.ts'
import { exportUndoneText } from './export-text.ts'

const APP_ELEMENT = 'honeycomb'
/** Where Nextcloud's page holds the server's capabilities, as JSON in base64. */
const CAPABILITIES_ELEMENT = 'initial-state-core-capabilities'
const PROTECTED = 'true'
const TRASHED = 'trashed'
const NO_TRASH_BIN = 'noTrashBin'
const FAILED = 'failed'

/** What the page says of the user's trash bin; true where it says nothing, as *Undo* then tells the reason itself. */
function hasTrashBin(): boolean {
	const element = document.getElementById(CAPABILITIES_ELEMENT)
	if (!(element instanceof HTMLInputElement)) {
		return true
	}
	try {
		const { files } = JSON.parse(atob(element.value)) as { files?: { undelete?: boolean } } // cast: core's own shape, read with every part optional
		return files?.undelete === true
	} catch (error) {
		logger.warn('Could not read the capabilities of the server', { error })
		return true
	}
}

/** Whether an exported copy can go to the trash bin again: not with protected originals or without a trash bin (EDIT-008.11). */
export function offersUndo(): boolean {
	return document.getElementById(APP_ELEMENT)?.dataset.protectOriginals !== PROTECTED && hasTrashBin()
}

/** Moves the copy to the trash bin while it is as it was stored, and says how that ended. */
export async function undoExport({ fileId, etag, name }: ExportedFile, trash: typeof trashPictures = trashPictures): Promise<{ readonly isGone: boolean, readonly text: string }> {
	let result: string
	try {
		result = (await trash([[{ fileId, etag }]]))[0]?.[0]?.result ?? FAILED
	} catch (error) {
		logger.warn('Could not undo the export', { error })
		result = error instanceof TrashBinOffError ? NO_TRASH_BIN : FAILED
	}
	return { isGone: result === TRASHED, text: exportUndoneText(result, name) }
}
