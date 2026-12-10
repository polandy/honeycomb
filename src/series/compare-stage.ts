// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CompareCommand } from '../logic/compare-keys.ts'
import type { CompareMode, PairState, Side } from '../logic/compare-pair.ts'
import type { CompareView } from '../logic/compare-view.ts'
import type { Point, Size } from '../logic/loupe-zoom.ts'
import type { PaneAction } from '../logic/pane-gesture.ts'

import { computed, shallowRef, watch } from 'vue'
import { activeSide, blinkKey, cycleZoom, geometriesFor, linkedSides, moveWipe, nextMode, otherSide, panSides, refit, setActive, setLinked, setMode, sidesAt, startPair, stepZoom, swapPair, toggleZoom, zoomSides } from '../logic/compare-pair.ts'
import { imageBox, wheelFactor } from '../logic/compare-view.ts'

/** A pane's size before it is measured. */
const UNMEASURED: Size = { width: 0, height: 0 }

/** The zoom, pan, view and wipe of the two photos in their panes (SERIES-010.1 to SERIES-010.3, SERIES-010.10). */
export function useCompareStage(images: () => readonly [Size, Size], devicePixelRatio: () => number) {
	const panes = shallowRef<readonly [Size, Size]>([UNMEASURED, UNMEASURED])
	const pair = shallowRef<PairState>(startPair(geometriesFor('side', panes.value, images(), devicePixelRatio())))
	const mode = computed(() => pair.value.mode)
	// Reads only the mode, so the refit below does not retrigger it.
	const geometries = computed(() => geometriesFor(mode.value, panes.value, images(), devicePixelRatio()))
	watch(geometries, (now) => {
		pair.value = refit(pair.value, now)
	})

	/** The panes shown: both side by side, one in blink and wipe. */
	const paneSides = computed((): readonly Side[] => pair.value.mode === 'side' ? [0, 1] : [0])

	/** A pane measured its size. */
	function measure(pane: Side, size: Size) {
		const next: [Size, Size] = [panes.value[0], panes.value[1]]
		next[pane] = size
		panes.value = next
	}

	/** The centre of a pane. */
	const centreOf = (pane: Side): Point => ({ x: panes.value[pane].width / 2, y: panes.value[pane].height / 2 })

	/** The sides a gesture at a pane point moves. */
	const sidesOf = (pane: Side, point: Point) => sidesAt(pair.value, pane, point.x, panes.value[pane].width)

	/** A pointer gesture on a pane: a toggle, a pan or a pinch. */
	function gesture(pane: Side, action: PaneAction) {
		if (action.kind === 'toggle') {
			pair.value = toggleZoom(pair.value, geometries.value, sidesOf(pane, action.point), action.point)
			return
		}
		if (action.kind === 'pan') {
			pair.value = panSides(pair.value, geometries.value, sidesOf(pane, { x: 0, y: 0 }), action.dx, action.dy)
			return
		}
		const sides = sidesOf(pane, action.centre)
		const zoomed = zoomSides(pair.value, geometries.value, sides, action.centre, pair.value.views[sides[0]!].scale * action.factor)
		pair.value = panSides(zoomed, geometries.value, sides, action.dx, action.dy)
	}

	/** The wheel over a pane point zooms there; with Ctrl it is a trackpad pinch. */
	function wheel(pane: Side, point: Point, deltaY: number, deltaMode: number, pinch: boolean) {
		const sides = sidesOf(pane, point)
		pair.value = zoomSides(pair.value, geometries.value, sides, point, pair.value.views[sides[0]!].scale * wheelFactor(deltaY, deltaMode, pinch))
	}

	/** A drag in a side's position navigator by shares of the photo moves its view and the linked one. */
	function navigate(side: Side, dx: number, dy: number) {
		const box = imageBox(pair.value.views[side], geometries.value[side])
		pair.value = panSides(pair.value, geometries.value, linkedSides(pair.value, side), -dx * box.width, -dy * box.height)
	}

	/** The pair after a stage command, or null for a command the stage does not handle. */
	function commanded(next: CompareCommand): PairState | null {
		const state = pair.value
		const active = activeSide(state)
		const sides = linkedSides(state, active)
		switch (next.kind) {
			case 'blink': return blinkKey(state)
			case 'next-view': return setMode(state, nextMode(state.mode))
			case 'link': return setLinked(state, !state.linked)
			case 'tab': return setActive(state, otherSide(active))
			case 'zoom-cycle': return cycleZoom(state, geometries.value)
			case 'zoom': return zoomSides(state, geometries.value, sides, centreOf(active), state.views[active].scale * next.factor)
			case 'pan': return panSides(state, geometries.value, sides, next.dx, next.dy)
			default: return null
		}
	}

	/** Runs a key's or button's command on the stage; false for one it does not handle. */
	function command(next: CompareCommand): boolean {
		const changed = commanded(next)
		if (changed !== null) {
			pair.value = changed
		}
		return changed !== null
	}

	return {
		pair,
		geometries,
		paneSides,
		measure,
		gesture,
		wheel,
		navigate,
		command,
		mode: (mode: CompareMode) => { pair.value = setMode(pair.value, mode) },
		zoomTo: (level: number | 'fit') => { pair.value = stepZoom(pair.value, geometries.value, level) },
		activate: (side: Side) => { pair.value = setActive(pair.value, side) },
		wipeTo: (to: number) => { pair.value = moveWipe(pair.value, to) },
		swap: () => { pair.value = swapPair(pair.value) },
		show: (views: readonly [CompareView, CompareView]) => { pair.value = { ...pair.value, views } },
	}
}
