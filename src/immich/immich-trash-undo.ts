// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WrittenState } from '../logic/immich-write-plan.ts'
import type { useToast } from '../shared/toast.ts'
import type { ImmichWriteApi } from './immich-write.ts'

import { t } from '@nextcloud/l10n'
import { errorCodeOf } from '../api/core.ts'
import { restoreRequests, sendWrites } from '../logic/immich-write-run.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { movedToTrashText, notRestoredText, restoredText } from './immich-write-text.ts'

/** What the undo of a trash is given: the write endpoint, the toast and who shows the restored assets. */
export interface TrashUndoContext {
	readonly write: ImmichWriteApi['write']
	readonly toast: Pick<ReturnType<typeof useToast>, 'show' | 'showError'>
	readonly restored: (connectionId: string, states: ReadonlyMap<string, WrittenState>) => void
}

/** The toast's *Undo* after a write that trashed assets: restores them and unflags their rejects (IMMICH-004.33). */
export function useTrashUndo(context: TrashUndoContext) {
	/** Offers the undo of the assets a write trashed, by the state written for each. */
	function offer(connectionId: string, trashed: ReadonlyMap<string, WrittenState>) {
		if (trashed.size > 0) {
			context.toast.show(movedToTrashText(trashed.size), { label: t('honeycomb', 'Undo'), run: () => fireAndLog(restore(connectionId, trashed), 'Could not restore the pictures from the Immich trash') })
		}
	}

	/** Restores the trashed assets block by block, shows those Immich restored unflagged and names the others. */
	async function restore(connectionId: string, trashed: ReadonlyMap<string, WrittenState>) {
		const { results, failure } = await sendWrites(restoreRequests(trashed), (requests) => context.write(connectionId, requests), () => undefined, errorCodeOf)
		if (failure !== null) {
			logger.error('Could not restore the pictures from the Immich trash', { error: failure.error })
		}
		const restored = new Map(results.filter(({ state }) => state === 'written').map(({ assetId }) => [assetId, { ...trashed.get(assetId)!, flag: 'unflagged' as const }]))
		if (restored.size > 0) {
			context.restored(connectionId, restored)
		}
		if (restored.size < trashed.size) {
			context.toast.showError(notRestoredText(trashed.size - restored.size))
		} else {
			context.toast.show(restoredText(restored.size))
		}
	}

	return { offer }
}
