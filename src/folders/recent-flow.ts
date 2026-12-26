// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { CountState } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { ListedAccess } from '../logic/writability.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { FolderListing } from './folder-count.ts'
import type { ResumeApi } from './resume.ts'

import { computed, ref, shallowRef } from 'vue'
import { folderListings, folderSetKey } from '../logic/folder-set.ts'
import { recentFolderSets, withPosition } from '../logic/recent.ts'
import { parsePositions, positionOf } from '../logic/resume-position.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { notOpenedText } from './recent-text.ts'

/** What *Recent* reads from the open cull. */
export interface RecentCull {
	readonly folderSet: () => FolderSet | null
	readonly progress: () => { decided: number, total: number }
	/** Whether the open cull's decided count can be shown (DECISIONS-002.26). */
	readonly count?: () => CountState
	readonly pairing: () => PairingSettings
	/** Decides the steps of the open cull that wait for a sidecar read, before another cull replaces it (XMP-008.24). */
	readonly settleSteps?: () => Promise<void>
}

/** How a folder set under *Recent* opens; apart from `RecentCull`, since it needs the resume flow. */
export interface RecentOpener {
	/** Opens the folder set's cull. */
	readonly open: (set: FolderSet, entries: ListingEntry[], access: ListedAccess) => void
	/** Opens the loupe of the cull just opened at the file. */
	readonly resumeAt: (fileId: PictureId) => void
	/** Opens the loupe of the open cull at its resume position. */
	readonly resumeOpen: () => void
}

/** The folder sets under *Recent* and how one opens at its position (DECISIONS-002.8). */
export function useRecent(api: ResumeApi, source: FolderListing, cull: RecentCull, toast: (message: string, action: ToastAction) => void) {
	const positions = shallowRef<ResumePosition[]>([])
	let reading = 0
	/** The open on its way, aborted by Stop, the folders screen or a later open (LISTING-003.29). */
	let running: AbortController | null = null
	/** Whether a folder set from *Recent* is being listed (GRID-001.13). */
	const listing = ref(false)
	/** The folder set that could not be listed, with why and how to list it again (APP-001.28). */
	const failed = shallowRef<{ text: string, retry: () => void } | null>(null)
	/** The folders the open has listed of all, null while none opens (LISTING-003.30). */
	const openProgress = shallowRef<{ done: number, total: number } | null>(null)

	/** The latest read of the stored positions. */
	let loaded: Promise<void> = Promise.resolve()

	/** Reads the stored positions again; a failed read keeps the list. */
	function refresh() {
		const read = ++reading
		loaded = api.loadPositions().then((answer) => {
			if (read === reading) {
				positions.value = parsePositions(answer)
			}
		}).catch((error: unknown) => logger.error('Could not read the recent folder sets', { error }))
	}

	/** Lists the folder set and opens it at its position; the open one resumes in place. */
	async function open({ folderSet, fileId }: ResumePosition, opener: RecentOpener) {
		const current = cull.folderSet()
		if (current !== null && folderSetKey(current) === folderSetKey(folderSet)) {
			opener.resumeOpen()
			return
		}
		await list(folderSet, opener.open, () => opener.resumeAt(fileId))
	}

	/** Lists the folder set and opens its cull without a position; the open one stays (XMP-007.10). */
	async function openSet(folderSet: FolderSet, openCull: RecentOpener['open']) {
		const current = cull.folderSet()
		if (current === null || folderSetKey(current) !== folderSetKey(folderSet)) {
			await list(folderSet, openCull, () => {})
		}
	}

	/** Lists the folder set and opens its cull, unless the open was stopped or replaced meanwhile; a failure keeps the cull. */
	async function list(folderSet: FolderSet, openCull: RecentOpener['open'], opened: () => void) {
		running?.abort()
		const run = new AbortController()
		running = run
		const { signal } = run
		const total = folderListings(folderSet).length
		let done = 0
		listing.value = true
		failed.value = null
		openProgress.value = { done, total }
		try {
			const onListed = () => {
				if (!signal.aborted) {
					openProgress.value = { done: ++done, total }
				}
			}
			const { listings } = await source.list(folderSet, null, { pairing: cull.pairing(), signal, onListed })
			const { entries, access } = await source.counts({ listings, pairing: cull.pairing() })
			await cull.settleSteps?.()
			if (!signal.aborted) {
				openCull(folderSet, entries, access)
				opened()
			}
		} catch (error) {
			if (signal.aborted) {
				return
			}
			logger.error('Could not list the recent folder set', { error })
			const text = notOpenedText(folderSet, error)
			const retry = () => fireAndLog(list(folderSet, openCull, opened), 'Could not list the folder set again')
			failed.value = { text, retry }
			toast(text, { label: t('honeycomb', 'Try again'), run: retry })
		} finally {
			if (running === run) {
				end()
			}
		}
	}

	/** Leaves the loading state of the open. */
	function end() {
		running = null
		listing.value = false
		openProgress.value = null
	}

	/** Stops the open on its way: its listings are aborted and nothing of it is shown (LISTING-003.29). */
	function cancel() {
		running?.abort()
		end()
	}

	const items = computed(() => recentFolderSets(positions.value, cull.folderSet(), cull.progress(), cull.count?.()))

	return {
		items,
		/** The newest stored position once the read answered, which *Cull* opens (BROWSE-002.14). */
		newest: async () => {
			await loaded
			return positions.value[0] ?? null
		},
		/** The positions with the counts *Recent* shows, which *Continue* offers (FOLDERS-007.26). */
		counted: computed(() => items.value.map(({ position, decided, total, count }) => ({ ...position, decided, total, ...(count === undefined ? {} : { count }) }))),
		refresh,
		open,
		openSet,
		list,
		cancel,
		listing,
		openProgress,
		failed,
		/** Leaves the error state, to choose another folder set. */
		dismissFailure: () => {
			failed.value = null
		},
		/** The stored positions, the most recent first. */
		stored: positions,
		/** The stored position of the folder set, or null. */
		positionOf: (folderSet: FolderSet) => positionOf(positions.value, folderSet),
		/** The positions API for the resume flow; a saved position is listed first. */
		positions: {
			loadPositions: () => api.loadPositions(),
			savePosition: async (position: ResumePosition, activeSeconds: number) => {
				await api.savePosition(position, activeSeconds)
				reading++
				positions.value = withPosition(positions.value, position)
			},
		} satisfies ResumeApi,
	}
}
