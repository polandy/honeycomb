// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPair, FolderPairPage } from '../logic/folder-pairs.ts'

import { ref, shallowRef } from 'vue'
import { logger } from '../shared/logger.ts'

/** The pairs asked for per request: the server's most. */
export const FOLDER_PAIRS_PAGE = 500

/** The server call of the folder pairs. */
export interface FolderPairsApi {
	readonly pairs: (offset: number, limit: number) => Promise<FolderPairPage>
}

/** The folder pairs of the Duplicates page: the first page at once, the next ones appended (DUPLICATES-004.14). */
export function useFolderPairs(api: FolderPairsApi) {
	const pairs = shallowRef<readonly FolderPair[]>([])
	const loaded = ref(false)
	const failed = ref(false)
	/** Counts the listings, so the pages of an older one are dropped. */
	let listing = 0

	/** Lists the pairs again; a first page that fails says so, a later one keeps what is shown. */
	async function reload(): Promise<void> {
		const own = ++listing
		failed.value = false
		try {
			const first = await api.pairs(0, FOLDER_PAIRS_PAGE)
			if (own !== listing) {
				return
			}
			pairs.value = first.pairs
			loaded.value = true
			let count = first.pairs.length
			while (count < first.total) {
				const next = await api.pairs(count, FOLDER_PAIRS_PAGE)
				if (own !== listing || next.pairs.length === 0) {
					return
				}
				const listed = new Set(pairs.value.map(({ id }) => id))
				pairs.value = [...pairs.value, ...next.pairs.filter(({ id }) => !listed.has(id))]
				count += next.pairs.length
			}
		} catch (error) {
			logger.warn('Listing the folder pairs failed', { error })
			failed.value = !loaded.value && own === listing
		}
	}

	return { pairs, loaded, failed, open: reload, reload }
}

/** The folder pairs of the page. */
export type FolderPairsRun = ReturnType<typeof useFolderPairs>
