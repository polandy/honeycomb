// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { CommonDecision, DecisionIntent } from '../logic/decision-change.ts'
import type { FocusMove } from '../logic/grid-layout.ts'
import type { HotkeyIntent } from '../logic/hotkeys.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { Series } from '../logic/series.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'
import type { useSelectionMode } from './selection-mode.ts'

import { stepRating } from '../logic/hotkeys.ts'
import { positionFileId } from '../logic/resume-position.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** What the grid exposes to its keys. */
export interface GridFocus {
	focusedIndex: () => number
	step: (move: FocusMove) => unknown
	reveal: (index: number) => unknown
	jumpSeries: (direction: 'previous' | 'next') => unknown
}

/** What the keys of every source's grid act on. */
export interface GridCoreTargets<P extends Picture<SourceEntry>> {
	grid: () => GridFocus | null
	view: () => readonly P[]
	selection: ReturnType<typeof useSelectionMode<P>>
	common: (chosen: readonly P[]) => CommonDecision
	decide: (intent: DecisionIntent, chosen: readonly P[]) => void
	openLoupe: (index: number) => void
	toggleFullscreen: () => void
}

/** What the keys of the filters and `Esc` act on, over a folder and over the search results. */
export interface FilterKeyTargets {
	toggleFiltersOff: () => void
	filtersOpen: Ref<boolean>
	/** The Browse search, whose Esc comes after the filter bar and selection mode (KEYS-001.16). */
	search?: { escape: () => boolean }
}

/** What the folder grid's keys act on. */
export interface GridHotkeyTargets extends GridCoreTargets<Picture<ListingEntry>>, FilterKeyTargets {
	seriesOf: () => ReadonlyMap<Picture<ListingEntry>, Series<Picture<ListingEntry>>>
	pickRest: (picked: Picture<ListingEntry>, rest: Pictures) => void
	/** Tells that the focused photo is in no series (KEYS-001.13). */
	notInSeries: () => void
	openTags: (chosen: Pictures) => boolean
	headerShown: Ref<boolean>
}

/** The selection in selection mode, else the focused photo. */
export function chosenAt<P extends Picture<SourceEntry>>({ selection, view }: GridCoreTargets<P>, index: number): readonly P[] {
	return selection.selecting.value ? selection.selected.value : view().slice(index, index + 1)
}

/** The focused tile's index, the first while the grid is not there. */
const focusedOf = ({ grid }: Pick<GridCoreTargets<never>, 'grid'>) => grid()?.focusedIndex() ?? 0

/** The file a position names the grid's focused photo by, null without one. */
export function focusedFileId(view: Pictures, grid: Pick<GridFocus, 'focusedIndex'> | null): PictureId | null {
	const picture = grid === null ? undefined : view[grid.focusedIndex()]
	return picture === undefined ? null : positionFileId(picture)
}

/** The keys every source's grid shares: decide, move, the loupe, selection and fullscreen (KEYS-001.5, KEYS-001.6). */
export function gridCoreHotkeys<P extends Picture<SourceEntry>>(targets: GridCoreTargets<P>): HotkeyHandlers {
	const { grid, view, selection } = targets
	const focusedIndex = () => focusedOf(targets)

	/** Decides the selection in selection mode, else the focused photo; `advance` then moves the focus on unless the photo left the view. */
	function decideByKey(intent: HotkeyIntent, advance: boolean): boolean {
		const index = focusedIndex()
		const chosen = chosenAt(targets, index)
		if (chosen.length === 0) {
			return false
		}
		targets.decide(intent.kind === 'ratingStep' ? { kind: 'rating', rating: stepRating(targets.common(chosen).rating, intent.step) } : intent, chosen)
		if (advance && view()[index] === chosen[0]) {
			grid()?.step('next')
		} else if (advance && view().length > 0) {
			grid()?.reveal(Math.min(index, view().length - 1))
		}
		return true
	}

	/** A key that moves the focus. */
	function step(move: FocusMove) {
		return () => {
			grid()?.step(move)
		}
	}

	/** A key that acts only while selecting; otherwise it stays unhandled. */
	function whileSelecting(act: () => void) {
		return () => {
			if (!selection.selecting.value) {
				return false
			}
			act()
			return true
		}
	}

	return {
		decide: decideByKey,
		previous: step('previous'),
		next: step('next'),
		up: step('up'),
		down: step('down'),
		first: step('first'),
		last: step('last'),
		loupe: () => {
			if (view().length === 0) {
				return false
			}
			targets.openLoupe(focusedIndex())
			return true
		},
		'select-all': selection.selectAll,
		'select-none': whileSelecting(selection.selectNone),
		close: whileSelecting(() => selection.setSelecting(false)),
		fullscreen: targets.toggleFullscreen,
	}
}

/** The keys of the filter bar, and `Esc`: the bar first, then `close`, then the search (KEYS-001.16). */
export function filterHotkeys({ filtersOpen, toggleFiltersOff, search }: FilterKeyTargets, close: HotkeyHandlers['close']): HotkeyHandlers {
	return {
		close: () => {
			if (filtersOpen.value) {
				filtersOpen.value = false
				return true
			}
			return close?.() === true || (search?.escape() ?? false)
		},
		'filter-bar': () => {
			filtersOpen.value = !filtersOpen.value
		},
		'filters-off': toggleFiltersOff,
	}
}

/** The folder grid's keys (`docs/dev/plan.md` Keyboard shortcuts). */
export function gridHotkeys(targets: GridHotkeyTargets): HotkeyHandlers {
	const { grid, view, headerShown } = targets
	const focusedIndex = () => focusedOf(targets)

	/** Picks the focused photo and rejects the rest of its series, else tells it is in none (KEYS-001.13). */
	function pickRest() {
		const picked = view()[focusedIndex()]
		const series = picked === undefined ? undefined : targets.seriesOf().get(picked)
		if (series === undefined) {
			targets.notInSeries()
			return
		}
		targets.pickRest(picked!, series.members.filter((member) => member !== picked))
	}

	const core = gridCoreHotkeys(targets)

	return {
		...core,
		...filterHotkeys(targets, core.close),
		'previous-series': () => {
			grid()?.jumpSeries('previous')
		},
		'next-series': () => {
			grid()?.jumpSeries('next')
		},
		header: () => {
			headerShown.value = !headerShown.value
		},
		tag: () => targets.openTags(chosenAt(targets, focusedIndex())),
		'pick-rest': pickRest,
	}
}
