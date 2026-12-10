// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CompareView, PaneGeometry } from './compare-view.ts'
import type { Point, Size } from './loupe-zoom.ts'

import { clampView, fitView, panView, zoomAt, zoomLevel } from './compare-view.ts'

/** A side of the two-photo compare: 0 is A, 1 is B. */
export type Side = 0 | 1

/** How the two photos are shown: next to each other, one at a time, or split by a handle. */
export type CompareMode = 'side' | 'blink' | 'wipe'

/** The geometry of A and of B. */
export type Geometries = readonly [PaneGeometry, PaneGeometry]

/** The view state of the two-photo compare. */
export interface PairState {
	readonly mode: CompareMode
	readonly linked: boolean
	readonly active: Side
	/** The photo blink shows. */
	readonly shown: Side
	/** Where the wipe handle stands, from 0 (all B) to 1 (all A). */
	readonly wipe: number
	readonly views: readonly [CompareView, CompareView]
}

/** The zoom levels Z cycles through after fit, in device pixels per image pixel. */
const CYCLE_LEVELS = [1, 2] as const

/** A level this close below a step counts as on it. */
const LEVEL_TOLERANCE = 0.001

/** The order V cycles the views in. */
const MODES: readonly CompareMode[] = ['side', 'blink', 'wipe']

/** The other side. */
export function otherSide(side: Side): Side {
	return side === 0 ? 1 : 0
}

/** Side by side, linked, both at fit, A active and the wipe halfway. */
export function startPair(geometries: Geometries): PairState {
	return { mode: 'side', linked: true, active: 0, shown: 0, wipe: 0.5, views: [fitView(geometries[0]), fitView(geometries[1])] }
}

/** The pair with the given sides' views changed. */
function withViews(pair: PairState, sides: readonly Side[], change: (view: CompareView, side: Side) => CompareView): PairState {
	const viewOf = (side: Side) => sides.includes(side) ? change(pair.views[side], side) : pair.views[side]
	return { ...pair, views: [viewOf(0), viewOf(1)] }
}

/** Both sides when linked, else only the given one. */
export function linkedSides(pair: PairState, side: Side): readonly Side[] {
	return pair.linked ? [0, 1] : [side]
}

/** The sides a gesture moves: both when linked; else the shown photo in blink, the side of the pointer in wipe, the touched pane side by side. */
export function sidesAt(pair: PairState, side: Side, x: number, width: number): readonly Side[] {
	if (pair.linked) {
		return [0, 1]
	}
	if (pair.mode === 'blink') {
		return [pair.shown]
	}
	if (pair.mode === 'wipe') {
		return [x < pair.wipe * width ? 0 : 1]
	}
	return [side]
}

/** Zooms the sides to a scale at a pane point. */
export function zoomSides(pair: PairState, geometries: Geometries, sides: readonly Side[], point: Point, scale: number): PairState {
	return withViews(pair, sides, (view, side) => zoomAt(view, geometries[side], point, scale))
}

/** Pans the sides by CSS pixels. */
export function panSides(pair: PairState, geometries: Geometries, sides: readonly Side[], dx: number, dy: number): PairState {
	return withViews(pair, sides, (view, side) => panView(view, geometries[side], dx, dy))
}

/** Fits the sides, which drops an unlinked offset. */
export function fitSides(pair: PairState, geometries: Geometries, sides: readonly Side[]): PairState {
	return withViews(pair, sides, (_, side) => fitView(geometries[side]))
}

/** Links or unlinks; linking keeps the offset where the zoom levels match, else B takes A's view. */
export function setLinked(pair: PairState, linked: boolean): PairState {
	if (!linked || pair.views[0].scale === pair.views[1].scale) {
		return { ...pair, linked }
	}
	return { ...pair, linked, views: [pair.views[0], pair.views[0]] }
}

/** The photo the keys decide: the shown one in blink, else the active one. */
export function activeSide(pair: PairState): Side {
	return pair.mode === 'blink' ? pair.shown : pair.active
}

/** Makes a side active; in blink the shown photo stays the active one. */
export function setActive(pair: PairState, side: Side): PairState {
	return pair.mode === 'blink' ? pair : { ...pair, active: side }
}

/** The centre of the active photo's pane. */
function activeCentre(pair: PairState, geometries: Geometries): Point {
	const { pane } = geometries[activeSide(pair)]
	return { x: pane.width / 2, y: pane.height / 2 }
}

/** Zooms the active side and its linked one to a level at their centre, or fits them. */
export function stepZoom(pair: PairState, geometries: Geometries, level: number | 'fit'): PairState {
	const side = activeSide(pair)
	const sides = linkedSides(pair, side)
	if (level === 'fit') {
		return fitSides(pair, geometries, sides)
	}
	return zoomSides(pair, geometries, sides, activeCentre(pair, geometries), level / geometries[side].dpr)
}

/** Z: fit, 100 %, 200 % and fit again, judged by the active photo; a level at or below fit is skipped. */
export function cycleZoom(pair: PairState, geometries: Geometries): PairState {
	const side = activeSide(pair)
	const view = pair.views[side]
	const level = zoomLevel(view, geometries[side])
	const next = CYCLE_LEVELS.find((step) => level < step - LEVEL_TOLERANCE)
	return stepZoom(pair, geometries, next ?? 'fit')
}

/** A click or double tap: 100 % at the point, or back to fit. */
export function toggleZoom(pair: PairState, geometries: Geometries, sides: readonly Side[], point: Point): PairState {
	if (!sides.every((side) => pair.views[side].fit)) {
		return fitSides(pair, geometries, sides)
	}
	return zoomSides(pair, geometries, sides, point, 1 / geometries[0].dpr)
}

/** The view after the given one, as V cycles. */
export function nextMode(mode: CompareMode): CompareMode {
	return MODES[(MODES.indexOf(mode) + 1) % MODES.length]!
}

/** Switches the view; blink starts on the active photo. */
export function setMode(pair: PairState, mode: CompareMode): PairState {
	const entersBlink = mode === 'blink' && pair.mode !== 'blink'
	return { ...pair, mode, shown: entersBlink ? pair.active : pair.shown }
}

/** Space: into blink on the active photo, then flips to the other. */
export function blinkKey(pair: PairState): PairState {
	return pair.mode === 'blink' ? { ...pair, shown: otherSide(pair.shown) } : setMode(pair, 'blink')
}

/** Moves the wipe handle, within 0 and 1. */
export function moveWipe(pair: PairState, to: number): PairState {
	return { ...pair, wipe: Math.min(1, Math.max(0, to)) }
}

/** Exchanges A and B: their views, the active and shown side, and the wipe mirrored. */
export function swapPair(pair: PairState): PairState {
	return {
		...pair,
		active: otherSide(pair.active),
		shown: otherSide(pair.shown),
		wipe: 1 - pair.wipe,
		views: [pair.views[1], pair.views[0]],
	}
}

/** Each photo in its own pane side by side; in blink and wipe both share the first pane. */
export function geometriesFor(mode: CompareMode, panes: readonly [Size, Size], images: readonly [Size, Size], dpr: number): Geometries {
	const paneOf = (side: Side) => mode === 'side' ? panes[side] : panes[0]
	return [{ pane: paneOf(0), image: images[0], dpr }, { pane: paneOf(1), image: images[1], dpr }]
}

/** Follows new geometries: a fitted view fits again, a zoomed one is clamped. */
export function refit(pair: PairState, geometries: Geometries): PairState {
	return withViews(pair, [0, 1], (view, side) => view.fit ? fitView(geometries[side]) : clampView(view, geometries[side]))
}
