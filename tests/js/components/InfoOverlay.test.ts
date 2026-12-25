// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { InfoLines } from '../../../src/loupe/info-overlay-text.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InfoOverlay from '../../../src/components/InfoOverlay.vue'
import { rgbHistogram } from '../../../src/logic/info-overlay/histogram.ts'
import { UNKNOWN_PLACE } from '../../../src/loupe/info-overlay-text.ts'
import { formatDateTime } from '../../../src/shared/l10n.ts'
import { useCanvas2d } from '../fake-canvas-2d.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.restoreAllMocks()
})

const TAKEN = 1_789_411_320
const LINES: InfoLines = { position: { index: 10, total: 12 }, edited: false, name: 'DSC_0412', captureTime: TAKEN, flag: 'unflagged', rating: 4 }
const RED = rgbHistogram(Uint8ClampedArray.from([255, 0, 0, 255]))
const GREY = rgbHistogram(Uint8ClampedArray.from([128, 128, 128, 255, 128, 128, 128, 255, 64, 64, 64, 255]))

function mountOverlay(props: Partial<{ state: 'off' | 'histogram' | 'details', histogram: typeof RED | null, lines: InfoLines }> = {}) {
	const canvas = useCanvas2d()
	return { wrapper: mount(InfoOverlay, { props: { state: 'details', histogram: null, lines: LINES, ...props } }), ...canvas }
}
const texts = (wrapper: ReturnType<typeof mountOverlay>['wrapper']) => wrapper.findAll('.info-overlay__line').map((line) => line.text())

describe('InfoOverlay', () => {
	// spec: EDIT-009.1
	it('renders nothing while off, the panel for the histogram and only the lines for the details', async () => {
		const { wrapper } = mountOverlay({ state: 'off' })
		expect(wrapper.find('*').exists()).toBe(false)

		await wrapper.setProps({ state: 'histogram' })
		expect(wrapper.attributes('data-state')).toBe('histogram')
		expect(wrapper.get('canvas').attributes()).toMatchObject({ role: 'img', 'aria-label': 'Histogram' })
		expect(texts(wrapper)).toEqual([])

		await wrapper.setProps({ state: 'details' })
		expect(wrapper.find('canvas').exists()).toBe(false)
		expect(texts(wrapper)).toHaveLength(4)
	})

	// spec: EDIT-009.6
	it('reads the place, the state, the name, the time, the flag and the stars', () => {
		const { wrapper } = mountOverlay()

		expect(texts(wrapper).slice(0, 3)).toEqual(['10 of 12 | Original', 'DSC_0412', formatDateTime(TAKEN)])
		expect(texts(wrapper)[3]).toMatch(/^Unflagged\s*·\s*★★★★4 stars$/)
		expect(wrapper.find('button').exists()).toBe(false)
	})

	// spec: EDIT-009.6
	it.each([['picked', 'Picked'], ['rejected', 'Rejected'], ['unflagged', 'Unflagged']] as const)('says %s as %s, without stars none', (flag, word) => {
		expect(texts(mountOverlay({ lines: { ...LINES, flag, rating: 0 } }).wrapper)[3]).toBe(word)
	})

	// spec: EDIT-009.6
	it('says Edited, one star, and leaves the time out where the photo has none', () => {
		const lines = texts(mountOverlay({ lines: { ...LINES, position: { index: 1, total: 1234 }, edited: true, captureTime: null, rating: 1 } }).wrapper)

		expect(lines[0]).toBe('1 of 1,234 | Edited')
		expect(lines).toHaveLength(3)
		expect(lines[2]).toMatch(/★1 star$/)
	})

	it('keeps a time of 0, the start of 1970', () => {
		expect(texts(mountOverlay({ lines: { ...LINES, captureTime: 0 } }).wrapper)[2]).toBe(formatDateTime(0))
	})

	it('says how many photos there are where the place is not known', () => {
		expect(texts(mountOverlay({ lines: { ...LINES, position: { index: UNKNOWN_PLACE, total: 51 } } }).wrapper)[0]).toBe('51 photos | Original')
	})

	it('cuts a long name in the middle, so its end stays', () => {
		const name = 'Holiday in the mountains with everybody 2026-09-14 DSC_0412'
		const { wrapper } = mountOverlay({ lines: { ...LINES, name } })

		expect(wrapper.get('.info-overlay__head').element.textContent! + wrapper.get('.info-overlay__tail').element.textContent!).toBe(name)
		expect(wrapper.get('.info-overlay__tail').element.textContent).toMatch(/0412$/)
	})

	it('announces nothing when the photo changes', () => {
		expect(mountOverlay().wrapper.find('[aria-live], [role=status]').exists()).toBe(false)
	})
})

describe('the histogram', () => {
	// spec: EDIT-009.4
	it('is an empty panel until the picture is counted, then draws three curves added over each other', async () => {
		const { wrapper, fills } = mountOverlay({ state: 'histogram' })
		expect(wrapper.get('canvas').attributes('data-histogram')).toBeUndefined()
		expect(fills).toEqual([])

		await wrapper.setProps({ histogram: GREY })
		expect(fills.map(({ blending }) => blending)).toEqual(['lighter', 'lighter', 'lighter'])
		expect(new Set(fills.map(({ colour }) => colour)).size).toBe(3)
		const highest = fills[0]!.points.filter(([, y]) => y === 0)
		expect(highest).toHaveLength(1)
		expect(highest[0]![0]).toBeCloseTo(32 * 400 / 63)
		expect(fills[0]!.points).toContainEqual([16 * 400 / 63, 112])
	})

	// spec: EDIT-009.5
	it('cuts a clipped end at the top of the panel and divides nothing by zero', () => {
		const { fills } = mountOverlay({ state: 'histogram', histogram: RED })

		expect(fills[0]!.points.at(-2)).toEqual([400, 0])
		expect(fills.flatMap(({ points }) => points.flat()).every(Number.isFinite)).toBe(true)
	})

	it('changes its digest with the picture and is empty again without one', async () => {
		const { wrapper, cleared } = mountOverlay({ state: 'histogram', histogram: RED })
		expect(wrapper.get('canvas').attributes('data-histogram')).toBe('63-0-0')

		await wrapper.setProps({ histogram: GREY })
		expect(wrapper.get('canvas').attributes('data-histogram')).toBe('80-80-80')
		await wrapper.setProps({ histogram: null })
		expect(wrapper.get('canvas').attributes('data-histogram')).toBeUndefined()
		expect(cleared()).toBe(3)
	})
})
