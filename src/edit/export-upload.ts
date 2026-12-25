// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ToastAction } from '../shared/toast.ts'
import type { EditContext } from './edit-context.ts'

import { shallowRef } from 'vue'
import { EXPORT_FAILURE, ExportError, storeExport } from '../api/index.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { useLeaveGuard } from '../shared/leave-guard.ts'
import { logger } from '../shared/logger.ts'
import { exportedText, exportStoppedText, storeFailureText } from './export-text.ts'
import { offersUndo as pageOffersUndo, undoExport } from './export-undo.ts'

/** What the uploads need; a test replaces the server and the page. */
export interface UploadDeps {
	readonly context: EditContext
	readonly say: (text: string, action?: ToastAction | null) => void
	/** Whether a file in the folder is in the listing on the screen, which then shows the copy. */
	readonly isListed?: (folder: string) => boolean
	/** Shows the listed folder as it is now; a caller may wait with it. */
	readonly listAgain?: (folder: string) => void
	readonly store?: typeof storeExport
	readonly offersUndo?: typeof pageOffersUndo
	readonly undo?: typeof undoExport
	/** Asks before the page is left while the answer is true. */
	readonly guardLeaving?: (isActive: () => boolean) => void
}

type Copy = Parameters<typeof storeExport>[0]

/** The dialog an upload started from. */
interface UploadDialog {
	readonly onStored: () => void
	/** Hears that the upload was stopped or failed; true when the dialog is still there and shows a failure. */
	readonly onEnded: (error: unknown, isStopped: boolean) => boolean
}

/** Nobody looks any more, so every end is told in a toast. */
const NO_DIALOG: UploadDialog = { onStored: () => undefined, onEnded: () => false }

/** The uploads of finished copies, which outlive their dialog and tell how they ended (EDIT-008.11, .14). */
export function useExportUploads({ context, say, isListed = () => false, listAgain = () => context.app.reloadFolder(), store = storeExport, offersUndo = pageOffersUndo, undo = undoExport, guardLeaving = useLeaveGuard }: UploadDeps) {
	const running = shallowRef(0)
	guardLeaving(() => running.value > 0)

	/** Takes the copy back and shows the folder as it is then. */
	async function takeBack(stored: Awaited<ReturnType<typeof storeExport>>, reload: () => void) {
		const { isGone, text } = await undo(stored)
		if (isGone) {
			reload()
		}
		say(text)
	}

	/** Uploads the copy into its folder; a failure no dialog shows stays on the screen and offers the same upload again. */
	return async function send(copy: Copy, request: Parameters<typeof storeExport>[1] = {}, dialog = NO_DIALOG, isOnScreen = isListed(copy.folder)): Promise<void> {
		const reload = isOnScreen ? () => listAgain(copy.folder) : () => undefined
		// The loupe that knows the listing may be closed by then, so what was listed stays so.
		const sendAgain = () => send(copy, {}, NO_DIALOG, isOnScreen || isListed(copy.folder))
		running.value += 1
		try {
			const stored = await store(copy, request)
			context.exportFolder.remember(copy.folder)
			dialog.onStored()
			reload()
			say(exportedText(stored.path), offersUndo() ? { label: t('honeycomb', 'Undo'), run: () => fireAndLog(takeBack(stored, reload), 'undo the export') } : null)
		} catch (error) {
			const isStopped = error instanceof ExportError && error.reason === EXPORT_FAILURE.ABORTED
			if (!isStopped) {
				logger.warn('Could not store the export', { error })
			}
			const isShown = dialog.onEnded(error, isStopped)
			if (isStopped) {
				context.sayError(exportStoppedText())
			} else if (!isShown) {
				context.sayError(storeFailureText(error), { label: t('honeycomb', 'Try again'), run: () => fireAndLog(sendAgain(), 'upload the copy again') })
			}
		} finally {
			running.value -= 1
		}
	}
}
