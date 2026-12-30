// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../../src/logic/decision.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { PreviewAnalysis } from '../../../src/series/compare-analysis.ts'
import type { PeakingAnswer, PeakingRequest } from '../../../src/series/peaking-job.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import CompareHelp from '../../../src/components/CompareHelp.vue'
import ComparePane from '../../../src/components/ComparePane.vue'
import CompareTwo from '../../../src/components/CompareTwo.vue'
import FileKindChip from '../../../src/components/FileKindChip.vue'
import FlagButtons from '../../../src/components/FlagButtons.vue'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { HISTOGRAM_BINS } from '../../../src/logic/histogram.ts'
import { exposed, fakeEditContext, writeOf } from '../edit/edit-fakes.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { openByTap, resetOpenByTap, secondTapOn } from '../pointer-tap.ts'
import { ActionsStub, DialogStub } from './stubs.ts'

const EXPOSURE = { exposureTime: 1 / 250, focalLength: 50, focalLength35: null, aperture: 2.8, iso: 400 }
const PAIR = picturesOf([
	listingEntry(1, '/Trip/IMG_1.JPG', { width: 6000, height: 4000, captureTime: 100, camera: 'Canon EOS R6', exposure: EXPOSURE }),
	listingEntry(2, '/Trip/IMG_2.JPG', { width: 6000, height: 4000, captureTime: 101, camera: 'Canon EOS R6', exposure: { ...EXPOSURE, iso: 800 } }),
]) as [Picture<ListingEntry>, Picture<ListingEntry>]
const ANALYSIS: PreviewAnalysis = {
	histogram: { bins: Array.from({ length: HISTOGRAM_BINS }, (_, bin) => bin), max: HISTOGRAM_BINS - 1, highlights: 1.25, shadows: 0 },
	clipping: { width: 2, height: 1, highlights: new Uint8ClampedArray(8), shadows: new Uint8ClampedArray(8) },
}

const FACE = { x: 0.45, y: 0.3, width: 0.05, height: 0.3 }
const MASK = { width: 1, height: 1, mask: new Uint8Array([255]), share: 1 }

/** A peaking worker that records its requests and answers when told. */
function fakeWorker() {
	const worker = {
		onmessage: null as ((event: MessageEvent<PeakingAnswer>) => void) | null,
		posted: [] as PeakingRequest[],
		postMessage: (request: PeakingRequest) => worker.posted.push(request),
		terminate: () => undefined,
		answer: (answer: PeakingAnswer) => worker.onmessage!({ data: answer } as MessageEvent<PeakingAnswer>),
	}
	return worker
}

/** A measured peaking answer. */
const measured = (id: number, sharpness: number): PeakingAnswer => ({ id, result: 'measured', mask: MASK, sharpness })

/** The compare of IMG_1 and IMG_2 measured at `width` × `height`, IMG_2 picked; `props` override the defaults. */
function mountTwo(props: Record<string, unknown> = {}, width = 1200, height = 800, provide: Record<symbol, unknown> = {}) {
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
			startPeaking: () => fakeWorker(),
			loadFaces: async () => ({ faces: [], failed: false }),
			...props,
		},
		global: { stubs: { NcDialog: DialogStub, NcActions: ActionsStub }, provide },
	})
}

const press = (wrapper: ReturnType<typeof mountTwo>, key: string, init: KeyboardEventInit = {}) => wrapper.find('.compare-two').trigger('keydown', { key, ...init })
function pressed(wrapper: ReturnType<typeof mountTwo>, label: string) {
	const found = wrapper.findAll('button').find((button) => button.text() === label)!
	return found.attributes('aria-pressed') ?? found.attributes('aria-checked')
}
const status = (wrapper: ReturnType<typeof mountTwo>) => wrapper.find('.compare-two__status [aria-live]').text()
const button = (wrapper: ReturnType<typeof mountTwo>, label: string) => wrapper.findAll('button').find((each) => each.text() === label)!
const text = (wrapper: ReturnType<typeof mountTwo>, selector: string) => wrapper.find(selector).text()

enableAutoUnmount(afterEach)
afterEach(resetOpenByTap)

describe('CompareTwo', () => {
	// spec: SERIES-010.13
	it('heads the view with its name and where it came from, in a modal dialog of its own keys', () => {
		const wrapper = mountTwo()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Compare 2 photos')
		expect(wrapper.find('[data-hotkeys-screen]').exists()).toBe(false)
		expect(wrapper.find('.compare-two__origin').text()).toBe('From the series compare · series 2 of 5')
		expect(wrapper.find('.compare-two__head').exists()).toBe(false)
		expect(wrapper.find('[data-actions="More"]').text()).toContain('Compare 2 photos')
		expect(wrapper.find('[data-actions="More"] .compare-two__origin').exists()).toBe(true)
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
		await wrapper.find('.compare-two__zoom-step').trigger('click')
		expect(wrapper.find('.compare-two__zoom').text()).toBe('200 %')
		expect(wrapper.find('.compare-two__navigator').exists()).toBe(true)
		await wrapper.find('.compare-two__zoom-step').trigger('click')
		expect(wrapper.find('.compare-two__navigator').exists()).toBe(false)
		expect(wrapper.find('.compare-two__zoom').text()).toMatch(/^Fit/)
	})

	// spec: SERIES-010.24
	it('steps the zoom with one button that names the step and gives each photo its own chip', async () => {
		const wrapper = mountTwo()
		await nextTick()
		const step = () => wrapper.find('.compare-two__zoom-step')

		expect(wrapper.findAll('.compare-two__pane .compare-two__zoom').map((chip) => chip.text())).toEqual(['Fit · 20 %', 'Fit · 20 %'])
		expect(step().text()).toBe('Fit')
		await step().trigger('click')
		expect(step().text()).toBe('100 %')
		expect(wrapper.findAll('.compare-two__pane .compare-two__zoom').map((chip) => chip.text())).toEqual(['100 %', '100 %'])
		await step().trigger('click')
		expect(step().text()).toBe('200 %')
		await step().trigger('click')
		expect(step().text()).toBe('Fit')
	})

	// spec: SERIES-010.23
	it('keeps Close, the view segment, the zoom step, Linked and More in one toolbar row', async () => {
		const wrapper = mountTwo()
		const row = wrapper.find('[role="toolbar"]')
		const direct = row.findAll(':scope > button, :scope > [role="group"] > button, :scope > [data-actions]').map((each) => each.attributes('aria-label') ?? (each.attributes('data-actions') ?? each.text()))

		expect(direct).toEqual(['Close', 'Side by side', 'Blink', 'Wipe', 'Fit', 'Linked', 'More'])
		await row.find('[aria-label="Close"]').trigger('click')
		expect(wrapper.emitted('close')).toEqual([[]])
	})

	// spec: SERIES-010.23
	it('holds the keys list and every tool in More and runs them from there', async () => {
		const wrapper = mountTwo({ startPeaking: () => fakeWorker() })
		const more = wrapper.find('[data-actions="More"]')
		const labels = more.findAll('button').map((each) => each.text())

		expect(labels).toEqual(['Keyboard shortcuts', 'Histogram', 'Clipping', 'Peaking', 'Sharper hint', 'Winner mode', 'Info', 'Face ▸', 'Eyes ▸'])
		await button(wrapper, 'Keyboard shortcuts').trigger('click')
		expect(wrapper.find('.compare-two__help').exists()).toBe(true)
		expect(pressed(wrapper, 'Info')).toBe('true')
		await button(wrapper, 'Info').trigger('click')
		expect(wrapper.find('.compare-two__info').exists()).toBe(false)
		await button(wrapper, 'Winner mode').trigger('click')
		expect(wrapper.emitted('winner')).toEqual([[]])
	})

	// spec: SERIES-010.25
	it('puts the status in a polite pill over the stage and keeps it out of the decision rows', async () => {
		const wrapper = mountTwo()
		await wrapper.setProps({ message: 'Swapped: IMG_2 is A.' })

		expect(wrapper.find('.compare-two__stage-wrap > .compare-two__status [aria-live="polite"]').text()).toBe('Swapped: IMG_2 is A.')
		expect(wrapper.find('.compare-two__decide .compare-two__status').exists()).toBe(false)
	})

	// spec: SERIES-010.26
	it('puts Swap, Undo and the next candidate in the decision rows', async () => {
		const wrapper = mountTwo({ winnerOn: true, next: { name: 'IMG_4', left: 2 }, canUndo: true })
		const decide = wrapper.find('.compare-two__decide')

		expect(decide.findAll('.compare-two__actions button').map((each) => each.text())).toEqual(['Swap', 'Next candidate', 'Undo'])
		expect(decide.findAll('.compare-two__actions button').map((each) => each.attributes('data-tip-key'))).toEqual(['S', 'N', 'Ctrl+Z'])
		await decide.findAll('.compare-two__actions button')[0]!.trigger('click')
		expect(wrapper.emitted('swap')).toEqual([[]])
		expect(wrapper.find('[role="toolbar"]').text()).not.toContain('Swap')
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
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		await nextTick()

		expect(wrapper.find('.compare-two__help').exists()).toBe(false)
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	// spec: SERIES-010.15
	it('keeps the view open on the Escape that its dialog closes the list with, before the list sees it', async () => {
		const add = window.addEventListener.bind(window)
		const skipList = vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
			if (!(typeof listener === 'function' && listener.name === 'onKeydown')) {
				add(type, listener, options)
			}
		})
		const wrapper = mountTwo()
		await press(wrapper, '?', { shiftKey: true })
		skipList.mockRestore()
		const closeList = (event: KeyboardEvent) => event.key === 'Escape' && wrapper.findComponent(CompareHelp).vm.$emit('close')
		window.addEventListener('keydown', closeList, true)

		await wrapper.find('.compare-two__pane').trigger('keydown', { key: 'Escape' })
		window.removeEventListener('keydown', closeList, true)

		expect(wrapper.emitted('close')).toBeUndefined()
	})

	// spec: SERIES-010.16
	it('turns focus peaking with Shift F and tints the edges of each photo\'s visible part', async () => {
		const worker = fakeWorker()
		const wrapper = mountTwo({ startPeaking: () => worker })

		await press(wrapper, 'F', { shiftKey: true })
		expect(worker.posted.map(({ url }) => url)).toEqual(['/image/1/0', '/image/2/0'])
		expect(worker.posted[0]!.part).toEqual({ x: 0, y: 0, width: 1, height: 1 })
		worker.answer(measured(worker.posted[0]!.id, 5))
		await nextTick()

		expect(pressed(wrapper, 'Peaking')).toBe('true')
		const masks = wrapper.findAll('.compare-two__peaking')
		expect(masks.map((mask) => mask.isVisible())).toEqual([true, false])
		expect(masks[0]!.attributes('style')).toContain('width: 100%')
		expect(text(wrapper, '.compare-two__captions')).not.toContain('Sharper')
	})

	// spec: SERIES-010.18
	it('puts the sharper hint on the caption of the sharper photo and says when both are about as sharp', async () => {
		const worker = fakeWorker()
		const wrapper = mountTwo({ startPeaking: () => worker })

		await button(wrapper, 'Sharper hint').trigger('click')
		worker.answer(measured(worker.posted[0]!.id, 100))
		worker.answer(measured(worker.posted[1]!.id, 112))
		await nextTick()

		const captions = wrapper.findAll('.compare-two__caption')
		expect(captions[1]!.find('.compare-two__note').text()).toBe('Sharper +12 %')
		expect(captions[0]!.find('.compare-two__note').exists()).toBe(false)
		expect(wrapper.findAll('.compare-two__peaking')).toHaveLength(0)

		await press(wrapper, '+')
		worker.answer(measured(worker.posted[2]!.id, 100))
		worker.answer(measured(worker.posted[3]!.id, 102))
		await nextTick()
		expect(wrapper.find('.compare-two__note').exists()).toBe(false)
		expect(status(wrapper)).toBe('About as sharp in the visible part.')
	})

	// spec: SERIES-010.19
	it('names a skipped small RAW preview in its caption', async () => {
		const worker = fakeWorker()
		const wrapper = mountTwo({ startPeaking: () => worker })

		await press(wrapper, 'F', { shiftKey: true })
		worker.answer({ id: worker.posted[0]!.id, result: 'skipped', pixels: 240_000 })
		worker.answer(measured(worker.posted[1]!.id, 100))
		await nextTick()

		expect(wrapper.findAll('.compare-two__caption')[0]!.find('.compare-two__note').text()).toBe('No peaking: preview 0.2 MP')
		expect(wrapper.findAll('.compare-two__note')).toHaveLength(1)
	})

	// spec: SERIES-010.17
	it('says which photo\'s peaking failed without the error text', async () => {
		const worker = fakeWorker()
		const wrapper = mountTwo({ startPeaking: () => worker })

		await press(wrapper, 'F', { shiftKey: true })
		worker.answer({ id: worker.posted[1]!.id, result: 'failed', error: new Error('Full image answered 404') })
		await nextTick()

		expect(status(wrapper)).toBe('Focus peaking of IMG_2 could not be computed.')
	})

	// spec: SERIES-010.21
	it('jumps both photos to the face with J and to its eyes with Shift J and says where', async () => {
		const loadFaces = vi.fn(async (picture: Picture<ListingEntry>) => ({ faces: picture.baseName === 'IMG_1' ? [FACE] : [], failed: false }))
		const wrapper = mountTwo({ loadFaces })
		await flushPromises()

		expect(button(wrapper, 'Face ▸').attributes('aria-disabled')).toBeUndefined()
		await press(wrapper, 'j')
		expect(status(wrapper)).toBe('Face 1 of 1, in photo A only (53 %).')
		expect(text(wrapper, '.compare-two__zoom')).toBe('53 %')
		await button(wrapper, 'Eyes ▸').trigger('click')
		expect(status(wrapper)).toBe('Eyes 1 of 1, in photo A only (152 %).')
	})

	// spec: SERIES-010.21
	it('disables Face and Eyes without face regions and says when they could not be read', async () => {
		const wrapper = mountTwo({ loadFaces: async () => ({ faces: [], failed: true }) })
		expect(button(wrapper, 'Face ▸').attributes('data-tip-reason')).toBe('Reading the face regions…')
		await flushPromises()

		expect(button(wrapper, 'Face ▸').attributes('aria-disabled')).toBe('true')
		expect(button(wrapper, 'Eyes ▸').attributes('data-tip-reason')).toBe('No face regions in these photos\' XMP.')
		expect(status(wrapper)).toBe('The face regions of a photo could not be read.')
		await press(wrapper, 'j')
		expect(text(wrapper, '.compare-two__zoom')).toBe('Fit · 20 %')
	})
})

describe('the compare that only looks', () => {
	// spec: SELFOLDERS-003.15
	it('offers no flag, no winner mode and no undo, and names where it came from', async () => {
		const wrapper = mountTwo({ viewOnly: true, origin: 'folders', place: null })
		await flushPromises()

		expect(wrapper.text()).toContain('From Selection folders')
		expect(wrapper.findAllComponents(FlagButtons)).toHaveLength(0)
		expect(wrapper.text()).not.toContain('Winner mode')
		expect(wrapper.text()).not.toContain('Undo')
		expect(wrapper.text()).toContain('Swap')
		for (const key of ['p', 'u', 'x', 'w', 'n']) {
			await wrapper.find('.compare-two').trigger('keydown', { key })
		}
		await wrapper.find('.compare-two').trigger('keydown', { key: 'z', ctrlKey: true })
		expect(Object.keys(wrapper.emitted()).filter((name) => ['decide', 'winner', 'nextCandidate', 'undo'].includes(name))).toEqual([])
		await wrapper.find('.compare-two').trigger('keydown', { key: 's' })
		expect(wrapper.emitted('swap')).toHaveLength(1)
	})

	// spec: SELFOLDERS-003.15
	it('leaves the deciding keys out of its list of keys', async () => {
		const wrapper = mountTwo({ viewOnly: true, origin: 'folders', place: null })
		await flushPromises()
		await wrapper.find('.compare-two').trigger('keydown', { key: '?' })

		const listed = wrapper.findComponent(CompareHelp).findAll('dt').map((each) => each.text())
		expect(listed).toContain('S')
		expect(listed.filter((each) => ['P U X', 'W', 'N', 'Ctrl+Z'].includes(each))).toEqual([])
	})
})

describe('the compare of an edited photo', () => {
	// spec: EDIT-007.2
	it('gives the pane the edit and sizes the side by what its crop keeps', async () => {
		const crop = { cx: 0, cy: 0, w: 300, h: 400, angle: 0 }
		const settings = { ...exposed(1), crop }
		const { context } = fakeEditContext({ stated: new Map([[1, writeOf(settings)]]), stored: new Map([[1, settings]]) })
		const wrapper = mountTwo({}, 1200, 800, { [EDIT_CONTEXT as symbol]: context })
		await flushPromises()

		const pane = wrapper.findAllComponents(ComparePane)[0]!
		expect(pane.props('edits')[0]!.edit!.settings!.values.exposure).toBe(1)
		expect(pane.props('edits')[1]).toBeNull()
		expect(pane.props('geometries').map(({ image }) => image)).toEqual([{ width: 300, height: 400 }, { width: 6000, height: 4000 }])
	})

	/** The compare with IMG_1 cropped to its left half, and IMG_2's face only if asked. */
	async function mountCropped(props: Record<string, unknown> = {}) {
		const settings = { ...exposed(1), crop: { cx: -150, cy: 0, w: 300, h: 400, angle: 0 } }
		const { context } = fakeEditContext({ stated: new Map([[1, writeOf(settings)]]), stored: new Map([[1, settings]]) })
		const wrapper = mountTwo(props, 1200, 800, { [EDIT_CONTEXT as symbol]: context })
		await flushPromises()
		return wrapper
	}

	// spec: EDIT-007.2
	it('measures the peaking of a cropped photo on the part of the original it shows', async () => {
		const worker = fakeWorker()
		const wrapper = await mountCropped({ startPeaking: () => worker })

		await press(wrapper, 'F', { shiftKey: true })

		expect(worker.posted[0]!.part).toEqual({ x: 0, y: 0, width: 0.5, height: 1 })
		expect(worker.posted[1]!.part).toEqual({ x: 0, y: 0, width: 1, height: 1 })
	})

	// spec: EDIT-007.2
	it('jumps to a face of the original where the cropped picture draws it', async () => {
		const face = { x: 0.2, y: 0.3, width: 0.1, height: 0.2 }
		const wrapper = await mountCropped({ loadFaces: async (picture: Picture<ListingEntry>) => ({ faces: picture.baseName === 'IMG_1' ? [face] : [], failed: false }) })

		await press(wrapper, 'j')

		// The face's middle lies at a quarter of the original, so at half of the left-half crop.
		expect(wrapper.findAllComponents(ComparePane)[0]!.props('pair').views[0]!.cx).toBeCloseTo(150)
	})
})

describe('CompareTwo opened by a tap', () => {
	// spec: LOUPE-002.37
	it('decides nothing on the second tap of the double tap that opened it, and decides on the next tap', async () => {
		openByTap()
		const wrapper = mountTwo()
		await flushPromises()
		const reject = wrapper.find('[aria-label="Reject A"]').element

		secondTapOn(reject)
		expect(wrapper.emitted('decide')).toBeUndefined()

		secondTapOn(reject)
		expect(wrapper.emitted('decide')).toEqual([[0, 'rejected']])
	})
})
