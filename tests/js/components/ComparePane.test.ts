// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Geometries, PairState, Side } from '../../../src/logic/compare-pair.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { PreviewAnalysis } from '../../../src/series/compare-analysis.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import CompareHistogram from '../../../src/components/CompareHistogram.vue'
import CompareNavigator from '../../../src/components/CompareNavigator.vue'
import ComparePane from '../../../src/components/ComparePane.vue'
import EditedPicture from '../../../src/edit/EditedPicture.vue'
import { startPair } from '../../../src/logic/compare-pair.ts'
import { HISTOGRAM_BINS } from '../../../src/logic/histogram.ts'
import { writeOf } from '../edit/edit-fakes.ts'

const GEOMETRY = { pane: { width: 1200, height: 800 }, image: { width: 6000, height: 4000 }, dpr: 1 }
const GEOMETRIES: Geometries = [GEOMETRY, GEOMETRY]
const FITTED = startPair(GEOMETRIES)
const AT_100 = { scale: 1, cx: 3000, cy: 2000, fit: false }
const SOURCES = [{ preview: '/a/1024', full: '/a/full' }, { preview: '/b/1024', full: '/b/full' }] as const
const ANALYSIS: PreviewAnalysis = {
	histogram: { bins: Array.from({ length: HISTOGRAM_BINS }, () => 0), max: 0, highlights: 0, shadows: 0 },
	clipping: { width: 1, height: 1, highlights: new Uint8ClampedArray(4), shadows: new Uint8ClampedArray(4) },
}

/** A side's photo, which the pane reads only for an edited one. */
const pictureOf = (fileId: number): Picture<ListingEntry> => ({ folder: '/f', baseName: `IMG_${fileId}`, ambiguous: false, raw: null, rendered: { fileId } as ListingEntry, sidecars: [] })
const PICTURES = [pictureOf(1), pictureOf(2)] as const

/** Pane 0 drawing `layers` of `pair`, measured at 1200 × 800. */
function mountPane(pair: PairState = FITTED, layers: readonly Side[] = [0], extra: Record<string, unknown> = {}) {
	return mount(ComparePane, {
		attachTo: document.body,
		props: {
			layers,
			pair,
			geometries: GEOMETRIES,
			sources: SOURCES,
			pictures: PICTURES,
			edits: [null, null],
			analyses: [ANALYSIS, null],
			histogram: false,
			clipping: false,
			peaking: null,
			active: true,
			label: 'IMG_1, A',
			zoomText: 'Fit · 20 %',
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(1200, 800)
				return () => undefined
			},
			...extra,
		},
	})
}

const pointer = (pointerId: number, clientX: number, pointerType = 'mouse', button = 0) => ({ pointerId, clientX, clientY: 0, pointerType, button })

enableAutoUnmount(afterEach)

describe('ComparePane', () => {
	// spec: SERIES-010.3
	it('reports its size, and a click as a zoom toggle at the pointer on the side under it', async () => {
		const pane = mountPane()

		await pane.trigger('pointerdown', pointer(1, 300))
		await pane.trigger('pointerup', pointer(1, 300))

		expect(pane.emitted('size')).toEqual([[{ width: 1200, height: 800 }]])
		expect(pane.emitted('activate')).toEqual([[0]])
		expect(pane.emitted('gesture')).toEqual([[{ kind: 'toggle', point: { x: 300, y: 0 } }]])
	})

	// spec: SERIES-010.3
	it('pans with a drag, ignores the other mouse buttons and forgets a cancelled pointer', async () => {
		const pane = mountPane()

		await pane.trigger('pointerdown', pointer(1, 0, 'mouse', 2))
		await pane.trigger('pointerdown', pointer(2, 0))
		await pane.trigger('pointermove', pointer(2, 40))
		await pane.trigger('pointercancel', pointer(2, 40))
		await pane.trigger('pointerup', pointer(2, 40))

		expect(pane.emitted('activate')).toEqual([[0]])
		expect(pane.emitted('gesture')).toEqual([[{ kind: 'pan', dx: 40, dy: 0 }]])
	})

	// spec: SERIES-010.3
	it('passes the wheel with its delta and Ctrl as a pinch', async () => {
		const pane = mountPane()

		await pane.trigger('wheel', { clientX: 10, clientY: 20, deltaY: -100, deltaMode: 0, ctrlKey: true })

		expect(pane.emitted('wheel')).toEqual([[{ x: 10, y: 20 }, -100, 0, true]])
	})

	// spec: SERIES-010.3
	it('reports the loaded preview size and loads the full image only when zoomed past fit', async () => {
		const fitted = mountPane()
		const preview = fitted.find('img')
		Object.defineProperties(preview.element, { naturalWidth: { value: 1024 }, naturalHeight: { value: 683 } })
		await preview.trigger('load')

		expect(fitted.emitted('preview')).toEqual([[0, { width: 1024, height: 683 }]])
		expect(fitted.findAll('.compare-two__image').map((image) => image.attributes('src'))).toEqual(['/a/1024'])
		expect(mountPane({ ...FITTED, views: [AT_100, AT_100] }).findAll('.compare-two__image').map((image) => image.attributes('src'))).toEqual(['/a/1024', '/a/full'])
	})

	// spec: SERIES-010.3
	it('shows the position navigator only when zoomed and turns its drag into a navigate of the side', async () => {
		expect(mountPane().findComponent(CompareNavigator).exists()).toBe(false)
		const pane = mountPane({ ...FITTED, views: [AT_100, AT_100] })

		pane.findComponent(CompareNavigator).vm.$emit('move', 0.1, -0.2)

		expect(pane.emitted('navigate')).toEqual([[0, 0.1, -0.2]])
	})

	// spec: SERIES-010.12
	it('shows the histogram of each drawn side that has an analysis', () => {
		const pane = mountPane(FITTED, [1, 0], { histogram: true })

		expect(pane.findAllComponents(CompareHistogram)).toHaveLength(1)
		expect(pane.find('.compare-two__bar').attributes('style')).toContain('height: 0%')
	})

	// spec: SERIES-010.9
	it('in blink shows the big letter of the shown photo', () => {
		expect(mountPane({ ...FITTED, mode: 'blink', shown: 1 }, [1]).find('.compare-two__big-tag').text()).toBe('B')
	})

	// spec: SERIES-010.9
	it('in wipe clips A at the handle and moves it by arrows, with Shift further, and by a drag', async () => {
		const pane = mountPane({ ...FITTED, mode: 'wipe', wipe: 0.25 }, [1, 0])
		const handle = pane.find('[role="slider"]')

		await handle.trigger('keydown', { key: 'ArrowRight' })
		await handle.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
		await handle.trigger('keydown', { key: 'Enter' })
		await handle.trigger('pointermove', pointer(3, 600))

		expect(pane.findAll('.compare-two__layer').map((layer) => layer.attributes('style'))).toEqual(['clip-path: none;', 'clip-path: inset(0 75% 0 0);'])
		expect(handle.attributes('aria-valuenow')).toBe('25')
		expect(pane.emitted('wipe')).toEqual([[0.27], [0.15]])
	})

	// spec: SERIES-010.10
	it('activates the side under a press in wipe and the top layer on focus', async () => {
		const pane = mountPane({ ...FITTED, mode: 'wipe' }, [1, 0])

		await pane.trigger('pointerdown', pointer(1, 900, 'touch'))
		await pane.trigger('focus')

		expect(pane.emitted('activate')).toEqual([[1], [0]])
	})

	// spec: SERIES-010.24
	it('labels its photo with the zoom it was given', async () => {
		const pane = mountPane()
		expect(pane.find('.compare-two__zoom').text()).toBe('Fit · 20 %')
		await pane.setProps({ zoomText: '200 %' })
		expect(pane.find('.compare-two__zoom').text()).toBe('200 %')
	})
})

describe('a compare pane of an edited photo', () => {
	const cropped = writeOf({ values: {}, grayscale: false, crop: { cx: -150, cy: 0, w: 300, h: 400, angle: 2 } })

	// spec: EDIT-007.2
	it('draws it through EditedPicture and no unedited picture, the other side stays an image', () => {
		const pane = mountPane(FITTED, [0, 1], { edits: [{ edit: cropped, frame: { width: 300, height: 400 } }, null] })

		expect(pane.findComponent(EditedPicture).props('edit')).toBe(cropped)
		expect(pane.findAll('.compare-two__image').filter((each) => each.element.tagName === 'IMG').map((each) => each.attributes('src'))).toEqual(['/b/1024'])
	})

	// spec: EDIT-007.2
	it('lays the overlays of the whole original over the crop, turned with its angle', () => {
		const pane = mountPane(FITTED, [0], { clipping: true, edits: [{ edit: cropped, frame: { width: 300, height: 400 } }, null] })

		// 600 x 400 original, the crop keeps the left half.
		expect(pane.get('.compare-two__overlays').attributes('style')).toBe('left: 0%; top: 0%; width: 200%; height: 100%; transform-origin: 25% 50%; transform: rotate(-2deg);')
	})

	// spec: EDIT-007.2
	it('leaves the overlays in place without a crop', () => {
		const pane = mountPane(FITTED, [0], { clipping: true, edits: [{ edit: writeOf({ values: {}, grayscale: true, crop: null }), frame: { width: 600, height: 400 } }, null] })

		expect(pane.get('.compare-two__overlays').attributes('style')).toBeUndefined()
	})

	// spec: EDIT-007.2
	it('turns the overlays with a photo the sidecar turned', () => {
		const turned = writeOf({ values: {}, grayscale: true, crop: null }, 6)
		const pane = mountPane(FITTED, [0], { clipping: true, edits: [{ edit: turned, frame: { width: 400, height: 600 } }, null] })

		const overlays = pane.get('.compare-two__turned').element as HTMLElement
		expect(overlays.style.transform).toBe('matrix(0, 1, -1, 0, 0, 0)')
		expect([parseFloat(overlays.style.width), parseFloat(overlays.style.left)]).toEqual([150, -25])
		expect(overlays.querySelector('.compare-two__clipping')).not.toBeNull()
	})

	// spec: EDIT-007.2
	it('gives the position navigator the side\'s edit', () => {
		const pane = mountPane({ ...FITTED, views: [AT_100, AT_100] }, [0], { edits: [{ edit: cropped, frame: { width: 300, height: 400 } }, null] })

		expect(pane.findComponent(CompareNavigator).props('thumb')).toEqual({ picture: PICTURES[0], edit: cropped })
	})
})
