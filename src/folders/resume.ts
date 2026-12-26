// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CountState } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ResumePosition } from '../logic/resume-position.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { COUNT_STATE } from '../logic/decision.ts'
import { parsePositions, pictureHolding, positionFileId, positionOf, resumeIndex } from '../logic/resume-position.ts'
import { saveQueue } from '../logic/save-queue.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** The server seams of the resume position (ADR 0012). */
export interface ResumeApi {
	loadPositions(): Promise<unknown>
	savePosition(position: ResumePosition, activeSeconds: number): Promise<void>
}

/** What the resume flow reads from the open cull and how it opens the loupe. */
export interface ResumeCull {
	readonly folderSet: () => FolderSet | null
	readonly pictures: () => readonly Picture<ListingEntry>[]
	readonly view: () => readonly Picture<ListingEntry>[]
	readonly progress: () => { decided: number, total: number }
	/** Whether the decided count is final, still read or cannot be known (DECISIONS-002.24, .27). */
	readonly countState?: () => CountState
	/** Whether the picture counts as decided (SERIES-005.14). */
	readonly decidedOf: (picture: Picture<ListingEntry>) => boolean
	/** The picture the loupe shows, null while it is closed. */
	readonly shown: () => Picture<ListingEntry> | null
	readonly openLoupe: (index: number) => void
	/** The whole active seconds since the last take (STATS-001.39). */
	readonly takeActiveSeconds: () => number
	/** Books the seconds back that a failed save did not carry. */
	readonly giveBackActiveSeconds: (seconds: number) => void
}

/** Saves where the user stands in the open cull and offers to continue at the stored position (DECISIONS-002.7). */
export function useResume(api: ResumeApi, cull: ResumeCull) {
	const fileId = ref<number | null>(null)
	const offered = ref(false)
	let tracking = false
	/** The count stored last for the open set, read or saved, which a decision in the grid updates (DECISIONS-002.24, .27). */
	const storedCount = shallowRef<{ decided: number, total: number } | null>(null)
	/** The file of the open set's stored position, which a count saved without the loupe keeps, also when its picture is gone (DECISIONS-002.10). */
	let storedFileId: number | null = null
	let counting = false
	let opening = 0
	let sent = ''
	// One key: only the latest position is worth sending.
	const queue = saveQueue<ResumePosition, null>(async (positions) => {
		await Promise.all(positions.map(async (position) => {
			const seconds = cull.takeActiveSeconds()
			try {
				await api.savePosition(position, seconds)
			} catch (error) {
				cull.giveBackActiveSeconds(seconds)
				throw error
			}
		}))
	}, { key: () => null })

	/** Sends the position, or keeps it as the latest to send once the save in flight settles. */
	function save(position: ResumePosition) {
		fireAndLog(queue([position]).then((result) => {
			if (!result.ok) {
				if (sent === JSON.stringify(position)) {
					sent = ''
				}
				logger.error('Could not save the resume position.', { error: result.error })
			}
		}), 'Could not save the resume position')
	}

	watch(() => {
		const shown = cull.shown()
		return [shown === null ? null : positionFileId(shown), cull.folderSet(), cull.progress().decided, cull.progress().total, cull.countState?.() ?? COUNT_STATE.FINAL, storedCount.value] as const
	}, ([shownId, folderSet, decided, total, state, stored], previous) => {
		if (shownId !== null) {
			fileId.value = shownId
			tracking = true
		}
		if (shownId !== null || (previous !== undefined && decided !== previous[2])) {
			dismiss()
		}
		const final = state === COUNT_STATE.FINAL
		counting ||= final && stored !== null && (decided !== stored.decided || total !== stored.total)
		const file = fileId.value ?? storedFileId
		// An unknown count misses the done folders, so only the stored one goes with the loupe's picture.
		const count = final ? { decided, total } : state === COUNT_STATE.UNKNOWN ? stored : null
		const wanted = final ? tracking || counting : tracking
		const position = wanted && count !== null && folderSet !== null && file !== null ? { folderSet, fileId: file, ...count } : null
		if (position !== null && JSON.stringify(position) !== sent) {
			sent = JSON.stringify(position)
			storedCount.value = { decided: position.decided, total: position.total }
			save(position)
		}
	})

	/** Forgets the stored position of the folder set opened before and returns the number of this open. */
	function reset(): number {
		dismiss()
		tracking = false
		storedCount.value = null
		storedFileId = null
		counting = false
		sent = ''
		return ++opening
	}

	/** Reads the stored position of the folder set just opened: its count to keep in step, and its picture to offer when `offering` and still there. */
	function readStored(opened: number, offering: boolean) {
		api.loadPositions().then((answer) => {
			const set = cull.folderSet()
			const position = set === null ? null : positionOf(parsePositions(answer), set)
			if (opened !== opening || position === null) {
				return
			}
			storedFileId = position.fileId
			// A count saved since the open is newer than this answer.
			storedCount.value ??= { decided: position.decided, total: position.total }
			if (offering && !tracking && pictureHolding(cull.pictures(), position.fileId) !== null) {
				fileId.value = position.fileId
				offered.value = true
			}
		}).catch((error: unknown) => logger.error('Could not read the resume positions.', { error }))
	}

	/** Reads the stored position of the folder set just opened and offers it while the user has not moved on. */
	function offer() {
		const opened = reset()
		fileId.value = null
		readStored(opened, true)
	}

	/** Opens the loupe at the file of the folder set just opened from *Recent*, without the offer (DECISIONS-002.8). */
	function resumeAt(stored: number) {
		const opened = reset()
		fileId.value = pictureHolding(cull.pictures(), stored) === null ? null : stored
		resume()
		readStored(opened, false)
	}

	/** Takes the offer's toolbar button away (DECISIONS-002.14). */
	function dismiss() {
		offered.value = false
	}

	const picture = computed(() => (fileId.value === null ? null : pictureHolding(cull.pictures(), fileId.value)))

	/** Opens the loupe at the stored picture (DECISIONS-002.9). */
	function resume() {
		dismiss()
		const index = picture.value === null ? -1 : resumeIndex(cull.view(), picture.value, cull.decidedOf)
		if (index >= 0) {
			cull.openLoupe(index)
		}
	}

	return {
		dismiss,
		offer,
		/** Whether the toolbar shows *Resume* for the stored position. */
		offered,
		resume,
		resumeAt,
		/** The base name of the picture *Resume* opens, null when there is none. */
		resumeName: computed(() => picture.value?.baseName ?? null),
	}
}
