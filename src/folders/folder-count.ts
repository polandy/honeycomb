// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { ListOptions } from '../api/listing.ts'
import type { FolderSetCount, Listing } from '../logic/cull.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { PairingSettings } from '../logic/pairing.ts'

import { onScopeDispose, ref, watch } from 'vue'
import { countFolderSet } from '../logic/cull.ts'
import { folderListings } from '../logic/folder-set.ts'
import { logger } from '../shared/logger.ts'

/** Lists one folder, with every folder below it but the `excluded` ones when `subfolders`. */
export type ListEntries = (path: string, subfolders: boolean, excluded?: readonly string[], options?: ListOptions) => Promise<Listing>

/** How the folder source lists: the listing's options and a call for each folder listed. */
export interface FolderListOptions extends ListOptions {
	readonly onListed?: () => void
}

/** The listings of every ticked folder of `set`, each without the excluded folders below it. */
function listFolderSet(set: FolderSet, listEntries: ListEntries, options?: FolderListOptions): Promise<Listing[]> {
	return Promise.all(folderListings(set).map(async ({ path, excluded }) => {
		const listing = await listEntries(path, set.subfolders, excluded, options)
		options?.onListed?.()
		return listing
	}))
}

/** The folder source's page: every ticked folder's listing at once. */
export interface FolderPage {
	readonly listings: readonly Listing[]
	readonly nextCursor: null
}

/** What the folder source counts by: the listed page and the pairing. */
export interface FolderCountsQuery {
	readonly listings: readonly Listing[]
	readonly pairing: PairingSettings
}

/** What the folder listing flows ask of the folder source (ADR 0058). */
export interface FolderListing {
	readonly list: (set: FolderSet, cursor: string | null, options?: FolderListOptions) => Promise<FolderPage>
	readonly counts: (query: FolderCountsQuery) => Promise<FolderSetCount>
}

/** The folder source's listing and counts alone, on the listing call given. */
export function folderListing(listEntries: ListEntries): FolderListing {
	return {
		list: async (set, _cursor, options) => ({ listings: await listFolderSet(set, listEntries, options), nextCursor: null }),
		counts: async ({ listings, pairing }) => countFolderSet(listings, pairing),
	}
}

/** The count of the folder set, kept current; each folder is listed once per switch position and exclusions, a failed or replaced one again next time. */
export function useFolderCount(set: Ref<FolderSet>, listEntries: ListEntries, pairing: () => PairingSettings) {
	const cache = new Map<string, Promise<Listing>>()
	const pending = new Set<string>()
	const count = ref<FolderSetCount | null>(null)
	const failed = ref(false)
	const counting = ref(false)
	const attempt = ref(0)
	let running = new AbortController()

	const listing: ListEntries = (path, subfolders, excluded = [], options) => {
		const key = JSON.stringify([path, subfolders, excluded, options?.pairing])
		let answer = cache.get(key)
		if (answer === undefined) {
			answer = listEntries(path, subfolders, excluded, options)
			pending.add(key)
			answer.then(() => pending.delete(key), () => {
				if (cache.get(key) === answer) {
					cache.delete(key)
				}
			})
			cache.set(key, answer)
		}
		return answer
	}
	const source = folderListing(listing)

	let latestCount = 0
	watch([set, pairing, attempt], async ([folderSet, settings]) => {
		const { paths, subfolders } = folderSet
		const current = ++latestCount
		running.abort()
		for (const key of pending) {
			cache.delete(key)
		}
		pending.clear()
		running = new AbortController()
		count.value = null
		failed.value = false
		counting.value = paths.length > 0
		if (paths.length === 0) {
			return
		}
		try {
			const { listings } = await source.list(folderSet, null, { signal: running.signal, pairing: settings })
			const counted = await source.counts({ listings, pairing: settings })
			if (current === latestCount) {
				count.value = counted
			}
		} catch (error) {
			if (current === latestCount && !running.signal.aborted) {
				logger.error('Could not count the photos', { subfolders, error })
				failed.value = true
			}
		}
		if (current === latestCount) {
			counting.value = false
		}
	}, { immediate: true })

	onScopeDispose(() => running.abort())

	return { count, failed, counting, retry: () => attempt.value++ }
}
