// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../../src/logic/decision.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { PreviewAnalysis } from '../../../src/series/compare-analysis.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import CompareTwo from '../../../src/components/CompareTwo.vue'
import FileKindChip from '../../../src/components/FileKindChip.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { HISTOGRAM_BINS } from '../../../src/logic/histogram.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const EXPOSURE = { exposureTime: 1 / 250, focalLength: 50, focalLength35: null, aperture: 2.8, iso: 400 }
const PAIR = picturesOf([
	listingEntry(1, '/Trip/IMG_1.JPG', { width: 6000, height: 4000, captureTime: 100, camera: 'Canon EOS R6', exposure: EXPOSURE }),
	listingEntry(2, '/Trip/IMG_2.JPG', { width: 6000, height: 4000, captureTime: 101, camera: 'Canon EOS R6', exposure: { ...EXPOSURE, iso: 800 } }),
]) as [Picture<ListingEntry>, Picture<ListingEntry>]
const ANALYSIS: PreviewAnalysis = {
	histogram: { bins: Array.from({ length: HISTOGRAM_BINS }, (_, bin) => bin), max: HISTOGRAM_BINS - 1, highlights: 1.25, shadows: 0 },
	clipping: { width: 2, height: 1, highlights: new Uint8ClampedArray(8), shadows: new Uint8ClampedArray(8) },
}

/** The compare of IMG_1 and IMG_2 measured at `width` × `height`, IMG_2 picked; `props` override the defaults. */
function mountTwo(props: Record<string, unknown> = {}, width = 1200, height = 800) {
	const decisions: Record<string, Decision> = { IMG_2: { ...UNDECIDED, flag: 'picked' } }
	return mount(CompareTwo, {
		attachTo: document.body,
		props: {
			pictures: PAIR,
			origin: 'series',
			place: { position: 1, count: 5 },
			decisionOf: (picture: Picture<ListingEntry>) => decisions[picture.baseName] ?? UNDECIDED,
			winnerOn: false,
			next: null,
			message: '',
			canUndo: false,
			imageUrl: (fileId: number, size: number) => `/image/${fileId}/${size}`,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(width, height)
				return () => undefined
			},
			devicePixelRatio: () => 1,
			analyse: vi.fn(async () => ANALYSIS),
			...props,
		},
		global: { stubs: { NcDialog: DialogStub } },
	})
}

const press = (wrapper: ReturnType<typeof mountTwo>, key: string, init: KeyboardEventInit = {}) => wrapper.find('.compare-two').trigger('keydown', { key, ...init })
const pressed = (wrapper: ReturnType<typeof mountTwo>, label: string) => wrapper.findAll('button').find((button) => button.text() === label)!.attributes('aria-pressed')
const status = (wrapper: ReturnType<typeof mountTwo>) => wrapper.find('.compare-two__status [aria-live]').text()

enableAutoUnmount(afterEach)

describe('CompareTwo', () => {
	// spec: SERIES-010.13
	it('heads the view with its name and where it came from, in a modal dialog of its own keys', () => {
		const wrapper = mountTwo()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Compare 2 photos')
		expect(wrapper.find('[data-hotkeys-screen]').exists()).toBe(false)
		expect(wrapper.find('.compare-two__origin').text()).toBe('From the series compare · series 2 of 5')
		expect(mountTwo({ origin: 'selection', place: null }).find('.compare-two__origin').text()).toBe('From a selection of 2')
		expect(mountTwo({ origin: 'loupe', place: null }).find('.compare-two__origin').text()).toBe('From the loupe')
	})

	// spec: SERIES-010.4
	it('names each photo with its side and pair kind and decides it from its caption', async () => {
		const wrapper = mountTwo()
		const captions = wrapper.findAll('.compare-two__caption')

		expect(captions.map((caption) => caption.find('.compare-two__name').text())).toEqual(['A · IMG_1', 'B · IMG_2'])
		expect(captions[0]!.findComponent(FileKindChip).exists()).toBe(true)
		expect(captions[1]!.findAll('.flag-buttons button').map((button) => button.attributes('aria-label'))).toEqual(['Pick B', 'Unflag B', 'Reject B'])
		expect(captions[1]!.find('[aria-label="Pick B"]').attributes('aria-pressed')).toBe('true')
		await captions[0]!.find('[aria-label="Reject A"]').trigger('click')

		expect(wrapper.emitted('decide')).toEqual([[0, 'rejected']])
	})

	// spec: SERIES-010.4
	it('decides the active photo by key, Tab on a photo moving the active side', async () => {
		const wrapper = mountTwo()

		await press(wrapper, 'p')
		await wrapper.findAll('.compare-two__pane')[0]!.trigger('keydown', { key: 'Tab' })
		await press(wrapper, 'x')

		expect(wrapper.emitted('decide')).toEqual([[0, 'picked'], [1, 'rejected']])
		expect(wrapper.findAll('.compare-two__pane').map((pane) => pane.classes('compare-two__pane--active'))).toEqual([false, true])
	})

	// spec: SERIES-010.10
	it('blinks with Space, cycles the views with V and returns to side by side, then closes, with Escape', async () => {
		const wrapper = mountTwo()

		await press(wrapper, ' ')
		expect(pressed(wrapper, 'Blink')).toBe('true')
		expect(wrapper.find('.compare-two__big-tag').text()).toBe('A')
		await press(wrapper, ' ')
		expect(wrapper.find('.compare-two__big-tag').text()).toBe('B')
		await press(wrapper, 'v')
		expect(pressed(wrapper, 'Wipe')).toBe('true')
		expect(wrapper.find('[role="slider"]').attributes('aria-valuenow')).toBe('50')
		await wrapper.find('[role="slider"]').trigger('keydown', { key: 'ArrowRight', shiftKey: true })
		expect(wrapper.find('[role="slider"]').attributes('aria-valuenow')).toBe('60')
		await press(wrapper, 'Escape')
		expect(pressed(wrapper, 'Side by side')).toBe('true')
		expect(wrapper.emitted('close')).toBeUndefined()
		await press(wrapper, 'Escape')

		expect(wrapper.emitted('close')).toEqual([[]])
	})

	// spec: SERIES-010.3
	it('says the zoom in its chip and steps it with Z and the zoom buttons', async () => {
		const wrapper = mountTwo()
		await nextTick()

		expect(wrapper.find('.compare-two__zoom').text()).toBe('Fit · 20 %')
		await press(wrapper, 'z')
		expect(wrapper.find('.compare-two__zoom').text()).toBe('100 %')
		await wrapper.findAll('button').find((button) => button.text() === '200 %')!.trigger('click')
		expect(wrapper.find('.compare-two__zoom').text()).toBe('200 %')
		expect(wrapper.find('.compare-two__navigator').exists()).toBe(true)
		await wrapper.findAll('button').find((button) => button.text() === 'Fit')!.trigger('click')
		expect(wrapper.find('.compare-two__navigator').exists()).toBe(false)
	})

	// spec: SERIES-010.2
	it('unlinks and links again with L and says what that means', async () => {
		const wrapper = mountTwo()

		await press(wrapper, 'l')
		expect(pressed(wrapper, 'Unlinked')).toBe('false')
		expect(status(wrapper)).toBe('Unlinked: a drag, zoom or click moves only the photo you touch. Link again keeps the offset.')
		await press(wrapper, 'l')

		expect(pressed(wrapper, 'Linked')).toBe('true')
		expect(status(wrapper)).toBe('Linked: both photos move together; the offset you made is kept.')
	})

	// spec: SERIES-010.9
	it('asks to swap with S, and shows the status the flow sets', async () => {
		const wrapper = mountTwo()

		await press(wrapper, 's')
		await wrapper.setProps({ message: 'Swapped: IMG_2 is A.' })

		expect(wrapper.emitted('swap')).toEqual([[]])
		expect(status(wrapper)).toBe('Swapped: IMG_2 is A.')
	})

	// spec: SERIES-010.5, SERIES-010.6, SERIES-010.8
	it('passes winner mode, the next candidate and undo on, and names the next candidate', async () => {
		const wrapper = mountTwo({ winnerOn: true, next: { name: 'IMG_4', left: 2 }, canUndo: true })

		expect(pressed(wrapper, 'Winner mode')).toBe('true')
		expect(wrapper.find('.compare-two__next').text()).toBe('Next candidate: IMG_4 · 2 left')
		await press(wrapper, 'w')
		await press(wrapper, 'n')
		await press(wrapper, 'z', { ctrlKey: true })
		await wrapper.findAll('button').find((button) => button.text() === 'Undo')!.trigger('click')

		expect(wrapper.emitted('winner')).toEqual([[]])
		expect(wrapper.emitted('nextCandidate')).toEqual([[0]])
		expect(wrapper.emitted('undo')).toEqual([[], []])
		await wrapper.setProps({ next: null })
		expect(wrapper.find('.compare-two__next').text()).toBe('No candidate left')
	})

	// spec: SERIES-010.11
	it('shows the EXIF of both photos with the rows that differ marked', async () => {
		const wrapper = mountTwo()
		const rows = wrapper.findAll('.compare-two__info tbody tr')

		expect(rows.map((row) => row.find('th').text())).toEqual(['Time', 'Exposure', 'Aperture', 'ISO', 'Focal length', 'Camera'])
		expect(rows[3]!.classes('compare-two__differs')).toBe(true)
		expect(rows[3]!.text()).toContain('differs')
		expect(rows[3]!.findAll('td.compare-two__value').map((cell) => cell.text())).toEqual(['ISO 400', 'ISO 800'])
		expect(rows[2]!.classes('compare-two__differs')).toBe(false)
		await press(wrapper, 'i')
		expect(wrapper.find('.compare-two__info').exists()).toBe(false)
	})

	// spec: SERIES-010.12
	it('shows a histogram of 64 bars and the clipped shares of each photo from its large preview', async () => {
		const analyse = vi.fn(async () => ANALYSIS)
		const wrapper = mountTwo({ analyse })

		await press(wrapper, 'h')
		await flushPromises()

		expect(analyse.mock.calls).toEqual([['/image/1/1024'], ['/image/2/1024']])
		const histograms = wrapper.findAll('.compare-two__histogram')
		expect(histograms).toHaveLength(2)
		expect(histograms[0]!.findAll('.compare-two__bar')).toHaveLength(HISTOGRAM_BINS)
		expect(histograms[0]!.text()).toBe('Highlights 1.3 % · shadows 0 %')
		await press(wrapper, 'c')
		expect(wrapper.findAll('.compare-two__clipping')).toHaveLength(2)
	})

	// spec: SERIES-010.14
	it('stacks the photos and starts without the EXIF table on a narrow screen', async () => {
		const wrapper = mountTwo({}, 412, 915)
		await nextTick()

		expect(wrapper.find('.compare-two__stage').classes('compare-two__stage--stacked')).toBe(true)
		expect(wrapper.find('.compare-two__info').exists()).toBe(false)
	})

	// spec: SERIES-010.15
	it('lists the keys in a dialog with ? and closes it with Escape before anything else', async () => {
		const wrapper = mountTwo()

		await press(wrapper, '?', { shiftKey: true })
		const help = wrapper.find('.compare-two__help')
		expect(help.findAll('dt').map((term) => term.text())).toContain('Space')
		expect(help.text()).not.toContain('phase 2')
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		await nextTick()

		expect(wrapper.find('.compare-two__help').exists()).toBe(false)
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	// spec: SERIES-010.15
	it('keeps the phase 2 tools out', () => {
		const text = mountTwo().text()

		expect(text).not.toMatch(/Peaking|Sharper|Faces|Eyes/)
	})
})
