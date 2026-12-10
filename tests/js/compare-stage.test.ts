// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { wheelFactor } from '../../src/logic/compare-view.ts'
import { useCompareStage } from '../../src/series/compare-stage.ts'

const IMAGE = { width: 6000, height: 4000 }
const PANE = { width: 1200, height: 800 }
const CENTRE = { x: 600, y: 400 }
const AT_100 = { scale: 1, cx: 3000, cy: 2000, fit: false }

/** Two 6000 × 4000 photos in measured 1200 × 800 panes, so fit is 0.2, refitted as a render would. */
async function measuredStage() {
	const stage = useCompareStage(() => [IMAGE, IMAGE], () => 1)
	stage.measure(0, PANE)
	stage.measure(1, PANE)
	await nextTick()
	return stage
}

describe('useCompareStage', () => {
	// spec: SERIES-010.3
	it('fits both photos once their panes are measured', async () => {
		const stage = await measuredStage()

		expect(stage.pair.value.views.map((view) => view.scale)).toEqual([0.2, 0.2])
		expect(stage.paneSides.value).toEqual([0, 1])
	})

	// spec: SERIES-010.2, SERIES-010.3
	it('zooms both linked photos to 100 % with a click and pans both with a drag', async () => {
		const stage = await measuredStage()

		stage.gesture(0, { kind: 'toggle', point: CENTRE })
		expect(stage.pair.value.views).toEqual([AT_100, AT_100])
		stage.gesture(1, { kind: 'pan', dx: 100, dy: 50 })

		expect(stage.pair.value.views.map(({ cx, cy }) => [cx, cy])).toEqual([[2900, 1950], [2900, 1950]])
	})

	// spec: SERIES-010.2
	it('pans only the touched photo while unlinked', async () => {
		const stage = await measuredStage()
		stage.gesture(0, { kind: 'toggle', point: CENTRE })

		expect(stage.command({ kind: 'link' })).toBe(true)
		stage.gesture(1, { kind: 'pan', dx: 100, dy: 0 })

		expect(stage.pair.value.views.map(({ cx }) => cx)).toEqual([3000, 2900])
	})

	// spec: SERIES-010.3
	it('zooms with a pinch about its centre and moves with its drag', async () => {
		const stage = await measuredStage()

		stage.gesture(0, { kind: 'pinch', centre: CENTRE, factor: 5, dx: 100, dy: 0 })

		expect(stage.pair.value.views.map(({ scale, cx }) => [scale, cx])).toEqual([[1, 2900], [1, 2900]])
	})

	// spec: SERIES-010.3
	it('zooms with the wheel at the pointer by the wheel factor', async () => {
		const stage = await measuredStage()

		stage.wheel(0, CENTRE, -100, 0, false)

		expect(stage.pair.value.views[1].scale).toBeCloseTo(0.2 * wheelFactor(-100, 0, false))
	})

	// spec: SERIES-010.3
	it('moves the view by a drag in the position navigator, in shares of the photo', async () => {
		const stage = await measuredStage()
		stage.zoomTo(1)

		stage.navigate(0, 0.1, 0)

		expect(stage.pair.value.views.map(({ cx }) => cx)).toEqual([3600, 3600])
	})

	// spec: SERIES-010.3, SERIES-010.10
	it('runs the keys it owns and refuses the rest', async () => {
		const stage = await measuredStage()

		expect(stage.command({ kind: 'zoom-cycle' })).toBe(true)
		expect(stage.pair.value.views[0]).toEqual(AT_100)
		stage.command({ kind: 'zoom', factor: 2 })
		stage.command({ kind: 'pan', dx: 80, dy: 0 })
		expect(stage.pair.value.views[0]).toEqual({ scale: 2, cx: 2960, cy: 2000, fit: false })
		stage.command({ kind: 'tab' })
		expect(stage.pair.value.active).toBe(1)
		stage.command({ kind: 'next-view' })
		expect(stage.pair.value.mode).toBe('blink')
		stage.command({ kind: 'blink' })
		expect(stage.pair.value.shown).toBe(0)

		expect(stage.command({ kind: 'swap' })).toBe(false)
	})

	// spec: SERIES-010.9, SERIES-010.10
	it('shows one pane in wipe, moves its handle, swaps the views with the handle mirrored and sets the active side', async () => {
		const stage = await measuredStage()
		stage.zoomTo(1)
		stage.command({ kind: 'link' })
		stage.gesture(1, { kind: 'pan', dx: 100, dy: 0 })

		stage.mode('wipe')
		stage.wipeTo(0.3)
		stage.swap()
		stage.activate(1)

		expect(stage.paneSides.value).toEqual([0])
		expect(stage.pair.value.wipe).toBe(0.7)
		expect(stage.pair.value.views.map(({ cx }) => cx)).toEqual([2900, 3000])
		expect(stage.pair.value.active).toBe(1)
	})
})
