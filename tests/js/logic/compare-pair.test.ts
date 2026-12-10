// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Geometries, PairState } from '../../../src/logic/compare-pair.ts'
import type { PaneGeometry } from '../../../src/logic/compare-view.ts'

import { describe, expect, it } from 'vitest'
import { activeSide, blinkKey, cycleZoom, fitSides, geometriesFor, linkedSides, moveWipe, nextMode, panSides, refit, setActive, setLinked, setMode, sidesAt, startPair, stepZoom, swapPair, toggleZoom, zoomSides } from '../../../src/logic/compare-pair.ts'
import { fitView } from '../../../src/logic/compare-view.ts'

const PANE = { width: 600, height: 500 }
const IMAGE = { width: 6000, height: 4000 }
const ONE: PaneGeometry = { pane: PANE, image: IMAGE, dpr: 1 }
const GEOS: Geometries = [ONE, ONE]

/** A pair zoomed to 100 % at the centre, linked. */
function zoomed(): PairState {
	return zoomSides(startPair(GEOS), GEOS, [0, 1], { x: 300, y: 250 }, 1)
}

describe('startPair', () => {
	// spec: SERIES-010.1
	it('starts side by side, linked, at fit, A active and the wipe halfway', () => {
		expect(startPair(GEOS)).toEqual({ mode: 'side', linked: true, active: 0, shown: 0, wipe: 0.5, views: [fitView(ONE), fitView(ONE)] })
	})
})

describe('linked zoom and pan', () => {
	// spec: SERIES-010.1
	it('zooms both photos at the same point when linked', () => {
		const pair = startPair(GEOS)
		const after = zoomSides(pair, GEOS, linkedSides(pair, 1), { x: 450, y: 250 }, 1)

		expect(after.views[0]).toEqual({ scale: 1, cx: 4350, cy: 2000, fit: false })
		expect(after.views[1]).toEqual(after.views[0])
	})

	// spec: SERIES-010.1
	it('pans both by the same amount when linked', () => {
		const after = panSides(zoomed(), GEOS, linkedSides(zoomed(), 0), 100, 0)

		expect(after.views[0].cx).toBe(2900)
		expect(after.views[1].cx).toBe(2900)
	})

	// spec: SERIES-010.2
	it('moves only the touched photo when unlinked', () => {
		const unlinked = setLinked(zoomed(), false)
		const after = panSides(unlinked, GEOS, linkedSides(unlinked, 1), 100, 0)

		expect(after.views[0].cx).toBe(3000)
		expect(after.views[1].cx).toBe(2900)
	})
})

describe('sidesAt', () => {
	// spec: SERIES-010.2
	it('names both sides when linked, else the photo under the gesture', () => {
		const linked = startPair(GEOS)
		const unlinked = setLinked(linked, false)

		expect(sidesAt(linked, 1, 10, 600)).toEqual([0, 1])
		expect(sidesAt(unlinked, 1, 10, 600)).toEqual([1])
		expect(sidesAt({ ...blinkKey(unlinked), shown: 1 }, 0, 10, 600)).toEqual([1])
		expect(sidesAt(setMode(unlinked, 'wipe'), 0, 200, 600)).toEqual([0])
		expect(sidesAt(setMode(unlinked, 'wipe'), 0, 400, 600)).toEqual([1])
	})
})

describe('setLinked', () => {
	// spec: SERIES-010.2
	it('keeps the offset on linking again where the zoom levels match', () => {
		const unlinked = setLinked(zoomed(), false)
		const shifted = panSides(unlinked, GEOS, [1], 100, 0)
		const relinked = setLinked(shifted, true)

		expect(relinked.views).toEqual(shifted.views)
		expect(panSides(relinked, GEOS, linkedSides(relinked, 0), 10, 0).views.map(({ cx }) => cx)).toEqual([2990, 2890])
	})

	// spec: SERIES-010.2
	it('gives B the view of A on linking where the zoom levels differ', () => {
		const unlinked = setLinked(zoomed(), false)
		const differ = zoomSides(unlinked, GEOS, [1], { x: 300, y: 250 }, 2)

		expect(setLinked(differ, true).views[1]).toEqual(differ.views[0])
	})

	// spec: SERIES-010.2
	it('drops the offset on fit', () => {
		const shifted = panSides(setLinked(zoomed(), false), GEOS, [1], 100, 0)
		const fitted = fitSides(setLinked(shifted, true), GEOS, [0, 1])

		expect(fitted.views).toEqual([fitView(ONE), fitView(ONE)])
	})
})

describe('zoom steps', () => {
	// spec: SERIES-010.3
	it('cycles fit, 100 %, 200 %, fit at the centre of the active photo, in device pixels', () => {
		const dense: Geometries = [{ ...ONE, dpr: 2 }, { ...ONE, dpr: 2 }]
		const first = cycleZoom(startPair(dense), dense)
		const second = cycleZoom(first, dense)

		expect(first.views[0].scale).toBe(0.5)
		expect(second.views[1].scale).toBe(1)
		expect(cycleZoom(second, dense).views[0]).toEqual(fitView(dense[0]))
	})

	// spec: SERIES-010.3
	it('skips the levels a small photo already passes at fit', () => {
		const small: Geometries = [{ pane: { width: 700, height: 500 }, image: { width: 600, height: 400 }, dpr: 1 }, { pane: { width: 700, height: 500 }, image: { width: 600, height: 400 }, dpr: 1 }]

		const first = cycleZoom(startPair(small), small)

		expect(first.views[0].scale).toBe(2)
		expect(cycleZoom(first, small).views[0]).toEqual(fitView(small[0]))
	})

	// spec: SERIES-010.3
	it('steps to a zoom level or fit on the active side and its linked one', () => {
		const unlinked = setActive(setLinked(startPair(GEOS), false), 1)
		const stepped = stepZoom(unlinked, GEOS, 2)

		expect(stepped.views[0]).toEqual(fitView(ONE))
		expect(stepped.views[1].scale).toBe(2)
		expect(stepZoom(stepped, GEOS, 'fit').views[1]).toEqual(fitView(ONE))
	})

	// spec: SERIES-010.3
	it('toggles 100 % at the point and back to fit', () => {
		const once = toggleZoom(startPair(GEOS), GEOS, [0, 1], { x: 450, y: 250 })

		expect(once.views[0]).toEqual({ scale: 1, cx: 4350, cy: 2000, fit: false })
		expect(toggleZoom(once, GEOS, [0, 1], { x: 0, y: 0 }).views[0]).toEqual(fitView(ONE))
	})
})

describe('views', () => {
	// spec: SERIES-010.10
	it('cycles side by side, blink, wipe', () => {
		expect(nextMode('side')).toBe('blink')
		expect(nextMode('blink')).toBe('wipe')
		expect(nextMode('wipe')).toBe('side')
	})

	// spec: SERIES-010.10
	it('enters blink on the active photo with Space, then flips', () => {
		const pair = blinkKey(setActive(startPair(GEOS), 1))

		expect(pair.mode).toBe('blink')
		expect(pair.shown).toBe(1)
		expect(blinkKey(pair).shown).toBe(0)
	})

	// spec: SERIES-010.4
	it('makes the shown photo the active one in blink, and a press elsewhere moves the active side only side by side', () => {
		const blink = { ...blinkKey(startPair(GEOS)), shown: 1 as const }

		expect(activeSide(blink)).toBe(1)
		expect(setActive(blink, 0)).toBe(blink)
		expect(activeSide(setActive(startPair(GEOS), 1))).toBe(1)
	})

	// spec: SERIES-010.10
	it('keeps the wipe between 0 and 1', () => {
		expect(moveWipe(startPair(GEOS), 1.4).wipe).toBe(1)
		expect(moveWipe(startPair(GEOS), -0.2).wipe).toBe(0)
		expect(moveWipe(startPair(GEOS), 0.3).wipe).toBe(0.3)
	})
})

describe('swapPair', () => {
	// spec: SERIES-010.9
	it('exchanges the views, flips the active and shown side and mirrors the wipe', () => {
		const pair = { ...zoomSides(setLinked(startPair(GEOS), false), GEOS, [1], { x: 300, y: 250 }, 2), wipe: 0.3 }
		const swapped = swapPair(pair)

		expect(swapped.views).toEqual([pair.views[1], pair.views[0]])
		expect(swapped.active).toBe(1)
		expect(swapped.shown).toBe(1)
		expect(swapped.wipe).toBeCloseTo(0.7)
	})
})

describe('geometriesFor', () => {
	// spec: SERIES-010.10
	it('gives each photo its own pane side by side, the first pane in blink and wipe', () => {
		const panes = [PANE, { width: 300, height: 200 }] as const
		const images = [IMAGE, { width: 3000, height: 2000 }] as const

		expect(geometriesFor('side', panes, images, 2)).toEqual([{ pane: PANE, image: IMAGE, dpr: 2 }, { pane: panes[1], image: images[1], dpr: 2 }])
		expect(geometriesFor('wipe', panes, images, 2)[1]).toEqual({ pane: PANE, image: images[1], dpr: 2 })
	})
})

describe('refit', () => {
	// spec: SERIES-010.1
	it('fits a fitted view to a new pane and clamps a zoomed one', () => {
		const small: Geometries = [{ ...ONE, pane: { width: 300, height: 250 } }, ONE]
		const after = refit({ ...startPair(GEOS), views: [fitView(ONE), { scale: 1, cx: 0, cy: 0, fit: false }] }, small)

		expect(after.views[0]).toEqual(fitView(small[0]))
		expect(after.views[1]).toEqual({ scale: 1, cx: 300, cy: 250, fit: false })
	})
})
