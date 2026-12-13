// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SharedAlbum } from '../logic/immich-write-plan.ts'
import type { WriteCheck } from '../logic/immich-write-run.ts'

import { ref, shallowRef } from 'vue'
import { REMOVAL_BLOCK } from '../logic/immich-remove-queue.ts'
import { logger } from '../shared/logger.ts'

/** What the confirmation asks of the app: Immich's check of the assets and whether the admin protects the originals. */
export interface RemoveConfirmContext {
	readonly check: (connectionId: string, assetIds: readonly string[]) => Promise<WriteCheck>
	readonly originalsProtected: boolean
}

/** The red confirmation of a removal from Immich: the count, the shared albums and whether the key may trash (IMMICH-009.3 to .5). */
export function useImmichRemoveConfirm(context: RemoveConfirmContext) {
	const open = ref(false)
	const count = ref(0)
	const checking = ref(false)
	const failed = ref(false)
	const canDelete = ref(true)
	const albums = shallowRef<readonly SharedAlbum[]>([])
	let confirmed: (() => void) | null = null

	/** Opens the confirmation for the pictures and reads their shared albums and the key's scope; `onConfirm` runs only on the red button. */
	async function ask(connectionId: string, pictures: readonly { readonly assetIds: readonly string[] }[], onConfirm: () => void) {
		if (context.originalsProtected || pictures.length === 0) {
			return
		}
		confirmed = onConfirm
		count.value = pictures.length
		albums.value = []
		canDelete.value = true
		failed.value = false
		checking.value = true
		open.value = true
		const ids = [...new Set(pictures.flatMap(({ assetIds }) => assetIds))]
		try {
			const found = new Map<string, SharedAlbum>()
			for (let start = 0; start < ids.length; start += REMOVAL_BLOCK) {
				const checked = await context.check(connectionId, ids.slice(start, start + REMOVAL_BLOCK))
				canDelete.value = canDelete.value && checked.canDelete
				for (const { sharedAlbum } of checked.assets) {
					if (sharedAlbum !== null) {
						found.set(sharedAlbum.name, sharedAlbum)
					}
				}
			}
			albums.value = [...found.values()]
		} catch (error) {
			logger.error('Could not check the photos in Immich before the removal', { error })
			failed.value = true
		} finally {
			checking.value = false
		}
	}

	/** Closes without sending anything (IMMICH-009.4). */
	function cancel() {
		open.value = false
		confirmed = null
	}

	/** Starts the removal once the check allows it. */
	function confirm() {
		if (checking.value || failed.value || !canDelete.value || confirmed === null) {
			return
		}
		const start = confirmed
		cancel()
		start()
	}

	return { open, count, checking, failed, canDelete, albums, ask, cancel, confirm, allowed: !context.originalsProtected }
}

/** The removal's confirmation of the app. */
export type ImmichRemoveConfirm = ReturnType<typeof useImmichRemoveConfirm>
