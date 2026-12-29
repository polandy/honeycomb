// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { GridLayout } from '../logic/grid-layout.ts'

import { nextTick, watch, watchPostEffect } from 'vue'
import { isAppended, isRemoval } from '../logic/appended.ts'
import { placeAnchor, placedScrollTop } from '../logic/grid-layout.ts'
import { keptIndex } from '../logic/loupe-pictures.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { GRID_TILE } from '../shared/tooltip-flow.ts'

/** What the grid's focus is kept on. */
export interface KeptFocusTargets<P> {
	pictures: () => readonly P[]
	focused: Ref<number>
	scroller: () => HTMLElement | null
	/** Scrolls and focuses the tile at the index. */
	reveal: (index: number) => Promise<void>
	/** Starts at the top again, as for the pictures of another cull. */
	toTop: () => void
	/** Places the grid itself while it holds its place over a change; true when it did (BROWSE-002.2). */
	held?: (previous: readonly P[], next: readonly P[]) => boolean
}

/** Whether one of the scroller's tiles has the focus, not a control above them such as a folder row. */
function tileFocused(scroller: HTMLElement | null): boolean {
	const tile = scroller?.ownerDocument.activeElement?.closest(GRID_TILE) ?? null
	return tile !== null && scroller!.contains(tile)
}

/** Keeps the focus on its photo when photos only leave the grid, as a decision the filters refuse does; other changes start at the top (IMMICH-003.25). */
export function useKeptFocus<P>(targets: KeptFocusTargets<P>) {
	watch(targets.pictures, (next, previous) => {
		if (targets.held?.(previous, next) === true || isAppended(previous, next)) {
			return
		}
		if (!isRemoval(previous, next)) {
			targets.toTop()
			return
		}
		const index = Math.max(0, keptIndex(previous, next, targets.focused.value))
		if (tileFocused(targets.scroller())) {
			fireAndLog(targets.reveal(index), 'Could not keep the focus on its photo')
		} else {
			targets.focused.value = index
		}
	})
}

/** What the grid holds its place with while photos join between the shown ones. */
export interface JoinedPlaceTargets {
	/** Whether joining photos leave the place alone; without it the grid starts at the top. */
	keeps: () => boolean
	layout: () => GridLayout
	height: () => number
	scrollTop: Ref<number>
	focused: Ref<number>
	scroller: () => HTMLElement | null
	/** Focuses the tile that takes the tab stop without scrolling to it. */
	focusTile: () => void
}

/** Holds the grid's place and focus while photos join anywhere, as results whose values are read late pass a filter (SEARCH-003.20). Before its first row has scrolled away only a focused tile is held, else nothing moves. True when it did. */
export function useJoinedPlace<P>(targets: JoinedPlaceTargets): (previous: readonly P[], next: readonly P[]) => boolean {
	let drawn = targets.layout()
	watchPostEffect(() => {
		drawn = targets.layout()
	})

	return (previous, next) => {
		if (!targets.keeps() || isAppended(previous, next) || !isRemoval(next, previous)) {
			return false
		}
		const { focused, scrollTop } = targets
		const scroller = targets.scroller()
		const hadFocus = tileFocused(scroller)
		const inPhotos = scrollTop.value > (drawn.rows[0]?.top ?? 0)
		const anchor = hadFocus || inPhotos ? placeAnchor(drawn, scrollTop.value, targets.height(), focused.value) : null
		// An untouched tab stop stays on the first tile, which is always rendered at the top.
		if (hadFocus || inPhotos || focused.value !== 0) {
			focused.value = next.indexOf(previous[focused.value]!)
		}
		if (anchor !== null) {
			scrollTop.value = placedScrollTop(targets.layout(), next.indexOf(previous[anchor.item]!), anchor.offset, targets.height())
		}
		fireAndLog(nextTick().then(() => {
			if (scroller !== null) {
				scroller.scrollTop = scrollTop.value
			}
			if (hadFocus) {
				targets.focusTile()
			}
		}), 'Could not hold the grid\'s place')
		return true
	}
}
