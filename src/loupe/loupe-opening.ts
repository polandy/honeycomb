// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { CompareLanding } from '../series/series-compare.ts'

import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { keptIndex, landingTarget, narrowSnapshot, snapshotIndex, switchedSnapshot } from '../logic/loupe-pictures.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { notSavedLine, useLoupeStatus } from './loupe-status.ts'

/** The search results the loupe pages through: every one found and those that pass their filters. */
export interface PagedResults {
	found(): readonly Picture<ListingEntry>[]
	filtered(): readonly Picture<ListingEntry>[]
}

/** No search results. */
const NO_RESULTS: PagedResults = { found: () => [], filtered: () => [] }

/** The open loupe's snapshot of the cull's own pictures, not reactive proxies, and shown index, null while the grid shows, what it shows of them and its picture, and closing it back to the grid; or the loupe over the search results, which grow while it shows them (SEARCH-003.6). */
export function useLoupeOpening(reveal: (index: number) => Promise<void> | undefined, passes: (picture: Picture<ListingEntry>) => boolean, keepsEmpty: () => boolean = () => false) {
	const loupe = shallowRef<{ pictures: readonly Picture<ListingEntry>[], index: number } | null>(null)
	/** Whether the loupe shows the search results, not the cull's pictures. */
	const overResults = ref(false)
	/** The status line of the loupe's bar (LOUPE-002.26). */
	const status = useLoupeStatus()
	/** The search results while the loupe shows them. */
	let results = NO_RESULTS
	const shown = computed(() => {
		if (loupe.value === null) {
			return null
		}
		const { index } = loupe.value
		if (overResults.value) {
			const found = results.found()
			const filtered = results.filtered()
			if (index >= found.length) {
				return null
			}
			const passing = new Set(filtered)
			return filtered === found ? { pictures: found, index } : narrowSnapshot(found, index, (picture) => passing.has(picture))
		}
		return narrowSnapshot(loupe.value.pictures, index, passes)
	})

	/** The cull's picture the loupe shows, null while the grid or the results show. */
	const picture = () => (loupe.value === null || overResults.value ? null : loupe.value.pictures[loupe.value.index] ?? null)

	/** Opens the loupe on the result at the index of the filtered results, which may grow while it shows them. */
	function openResults(index: number, paged: PagedResults) {
		results = paged
		overResults.value = true
		const found = paged.found()
		loupe.value = { pictures: found, index: found.indexOf(paged.filtered()[index]!) }
	}

	/** Shows the picture at the index of the shown pictures. */
	function page(index: number) {
		const pictures = overResults.value ? results.found() : loupe.value!.pictures
		loupe.value = { pictures, index: snapshotIndex(pictures, shown.value!.pictures, index) }
	}

	/** Shows where a compare opened from the loupe lands, if the loupe still shows it (SERIES-001.24). */
	function land(landing: CompareLanding<Picture<ListingEntry>>) {
		if (shown.value === null) {
			return
		}
		if (loupe.value!.pictures.length === 0) {
			if ('picture' in landing && passes(landing.picture)) {
				loupe.value = { pictures: [landing.picture], index: 0 }
			}
			return
		}
		const target = landingTarget(loupe.value!.pictures, shown.value.pictures, landing)
		const at = shown.value.pictures.indexOf(target)
		if (at >= 0) {
			page(at)
		}
	}

	/** Says flags the server did not take in the status line while the bar shows, and shows the first photo again; else `elsewhere` says it (LOUPE-002.29). */
	function notSaved(pictures: readonly Picture<ListingEntry>[], again: () => void, elsewhere: () => void) {
		if (!status.barShown.value || shown.value === null || pictures.length === 0) {
			elsewhere()
			return
		}
		status.fail(notSavedLine(pictures.map(({ baseName }) => baseName)), again)
		land({ kind: 'on', picture: pictures[0]! })
	}

	/** Runs a view switch: the loupe stays on its photo and pages the new view (BROWSE-002.17). */
	function keepOn(view: () => readonly Picture<ListingEntry>[], change: () => void) {
		const current = picture()
		change()
		if (current !== null) {
			loupe.value = switchedSnapshot(loupe.value!.pictures, view(), current)
		}
	}

	/** Closes the loupe and focuses its last picture in the grid. */
	async function close() {
		const kept = overResults.value ? keptIndex(results.found(), results.filtered(), loupe.value!.index) : loupe.value!.index
		const index = loupe.value!.pictures.length === 0 ? -1 : kept
		loupe.value = null
		status.clear()
		status.barShown.value = false
		overResults.value = false
		await nextTick()
		if (index >= 0) {
			await reveal(index)
		}
	}

	// Only the Cull view's loupe stays on a view without photos (LOUPE-002.31).
	watch(() => loupe.value?.pictures.length === 0 && (overResults.value || !keepsEmpty()), (leaves) => leaves && fireAndLog(close(), 'close the loupe of an empty view'))

	return { loupe, shown, overResults, picture, openResults, page, land, keepOn, close, status, notSaved }
}

/** Opens the loupe at the first undecided photo of the view, if there is one. */
export function openFirstUndecided<T>(view: readonly T[], decidedOf: (picture: T) => boolean, open: (index: number) => void) {
	const index = view.findIndex((picture) => !decidedOf(picture))
	if (index >= 0) {
		open(index)
	}
}
