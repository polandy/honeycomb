// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../../src/logic/decision.ts'
import type { SourceEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { Writability } from '../../../src/logic/writability.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import LoupeFilmstrip from '../../../src/components/LoupeFilmstrip.vue'
import LoupeInfo from '../../../src/components/LoupeInfo.vue'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import PanelDivider from '../../../src/components/PanelDivider.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { FILMSTRIP_OVERSCAN, FILMSTRIP_THUMB } from '../../../src/logic/filmstrip.ts'
import { INFO_PANEL } from '../../../src/logic/panel-width.ts'
import { listingEntry, pictureOf, picturesOf } from '../logic/listing-entries.ts'
import { pointer } from './loupe-pointer.ts'

const SET = { paths: ['/P'], subfolders: true }

/** The definition list under the info panel's headings, as term → value. */
function infoRows(wrapper: ReturnType<typeof mount>) {
	const terms = wrapper.findAll('dt').map((term) => term.text())
	const values = wrapper.findAll('dd').map((value) => value.text())
	return Object.fromEntries(terms.map((term, at) => [term, values[at]]))
}

describe('PanelDivider', () => {
	const mountDivider = () => mount(PanelDivider, { props: { width: 300, limits: INFO_PANEL, label: 'Resize' } })

	it('is a labelled vertical separator with its width and limits', () => {
		const divider = mountDivider().find('[role="separator"]')
		expect(divider.attributes()).toMatchObject({ 'aria-label': 'Resize', 'aria-orientation': 'vertical', 'aria-valuenow': '300', 'aria-valuemin': '220', 'aria-valuemax': '480' })
	})

	// spec: LOUPE-001.13
	it('widens the panel while dragged left and stops at the pointer up', async () => {
		const wrapper = mountDivider()
		const divider = wrapper.find('[role="separator"]')
		await pointer(divider, 'pointerdown', { id: 1, x: 500, time: 0 })
		await pointer(divider, 'pointermove', { id: 2, x: 400, time: 0 })
		await pointer(divider, 'pointermove', { id: 1, x: 450, time: 0 })
		await pointer(divider, 'pointerup', { id: 1, x: 450, time: 0 })
		await pointer(divider, 'pointermove', { id: 1, x: 300, time: 0 })
		expect(wrapper.emitted('update:width')).toEqual([[350]])
	})

	// spec: LOUPE-001.13
	it('resizes by keys and leaves other keys alone', async () => {
		const wrapper = mountDivider()
		const divider = wrapper.find('[role="separator"]')
		await divider.trigger('keydown', { key: 'End' })
		await divider.trigger('keydown', { key: 'a' })
		expect(wrapper.emitted('update:width')).toEqual([[480]])
	})
})

describe('LoupeInfo', () => {
	const mountInfo = (picture: Picture<SourceEntry>, decision: Decision = UNDECIDED, tagged: { tags?: string[], writability?: Writability } = {}) => mount(LoupeInfo, {
		props: { picture, folderSet: SET, decision, ...tagged },
	})

	// spec: LOUPE-001.13
	it('lists a pair\'s file facts and its decision without a preloading section', () => {
		const picture = pictureOf(
			listingEntry(1, '/P/Trip/IMG_1.JPG', { size: 4 * 1024 ** 2, width: 6000, height: 4000, captureTime: 1_700_000_000 }),
			listingEntry(2, '/P/Trip/IMG_1.CR3', { size: 25 * 1024 ** 2, mime: 'image/x-canon-cr3' }),
			listingEntry(3, '/P/Trip/IMG_1.xmp', { mime: 'application/octet-stream' }),
		)
		const wrapper = mountInfo(picture, { rating: 3, colourLabel: 'red', flag: 'picked', keepRaw: true })
		expect(infoRows(wrapper)).toMatchObject({
			Name: 'IMG_1',
			Folder: 'Trip',
			Size: '6,000 × 4,000',
			JPG: '4 MB',
			CR3: '25 MB',
			Sidecars: 'IMG_1.xmp',
			Rating: '3 stars',
			'Colour label': 'Red',
			Flag: 'Picked',
			'Keep RAW': 'yes',
		})
		expect(infoRows(wrapper).Captured).toMatch(/^Nov 1[45], 2023, \d{1,2}:\d{2} [AP]M$/)
		expect(wrapper.text()).not.toContain('Preloading')
	})

	// spec: LOUPE-001.23
	it('names each sidecar once by its file name', () => {
		const picture = pictureOf(
			listingEntry(1, '/P/IMG_1.JPG'),
			listingEntry(2, '/P/IMG_1.CR3', { mime: 'image/x-canon-cr3' }),
			listingEntry(3, '/P/IMG_1.JPG.xmp', { mime: 'application/octet-stream' }),
			listingEntry(4, '/P/IMG_1.xmp', { mime: 'application/octet-stream' }),
		)
		expect(infoRows(mountInfo(picture)).Sidecars).toBe('IMG_1.JPG.xmp, IMG_1.xmp')
	})

	// spec: LOUPE-001.23
	it('shows a lone RAW without unknown facts or the keep RAW row, and a dash for each empty value', () => {
		const wrapper = mountInfo(pictureOf(listingEntry(2, '/P/IMG_2.CR3', { mime: 'image/x-canon-cr3' })), { ...UNDECIDED, flag: 'rejected' })
		const rows = infoRows(wrapper)
		expect(rows).toMatchObject({ Sidecars: '—', Rating: '—', 'Colour label': '—', Flag: 'Rejected' })
		expect(Object.keys(rows)).not.toContain('Captured')
		expect(Object.keys(rows)).not.toContain('Size')
		expect(Object.keys(rows)).not.toContain('Keep RAW')
		expect(Object.keys(rows)).not.toContain('JPG')
	})

	it('names an unflagged and unkept pair so', () => {
		const picture = pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(2, '/P/IMG_1.CR3', { mime: 'image/x-canon-cr3' }))
		expect(infoRows(mountInfo(picture))).toMatchObject({ Flag: 'Unflagged', 'Keep RAW': 'no' })
	})

	// spec: TAGS-004.8, TAGS-004.9
	it('lists the tags by their full path and names the sidecars they are written to', () => {
		const picture = pictureOf(
			listingEntry(1, '/P/IMG_1.JPG'),
			listingEntry(2, '/P/IMG_1.CR3', { mime: 'image/x-canon-cr3' }),
			listingEntry(3, '/P/IMG_1.JPG.xmp', { mime: 'application/octet-stream' }),
			listingEntry(4, '/P/IMG_1.xmp', { mime: 'application/octet-stream' }),
			listingEntry(5, '/P/IMG_1_01.CR3.xmp', { mime: 'application/octet-stream' }),
		)
		const wrapper = mountInfo(picture, UNDECIDED, { tags: ['Anna', 'Places/Italy/Dolomites'], writability: 'writable' })

		expect(wrapper.findAll('.loupe-info__tags li').map((tag) => tag.text())).toEqual(['Anna', 'Places/Italy/Dolomites'])
		expect(infoRows(wrapper)['Written to']).toBe('IMG_1.JPG.xmp, IMG_1.xmp')
	})

	// spec: TAGS-004.9, LOUPE-002.18
	it('names the sidecars a writable picture writes, and why a locked one writes none', () => {
		const picture = pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(2, '/P/IMG_1.CR3', { mime: 'image/x-canon-cr3' }), listingEntry(3, '/P/IMG_1.CR3.xmp', { mime: 'application/octet-stream' }))
		const writtenTo = (writability?: Writability) => infoRows(mountInfo(picture, UNDECIDED, { tags: ['Anna'], ...(writability === undefined ? {} : { writability }) }))['Written to']

		expect(writtenTo('writable')).toBe('IMG_1.CR3.xmp, IMG_1.JPG.xmp')
		expect(writtenTo()).toBe('IMG_1.CR3.xmp, IMG_1.JPG.xmp')
		expect(writtenTo('readOnly')).toBe('Read only: you may not change this folder')
	})

	// spec: LOUPE-001.33
	it('leaves out Written to where it names the same files as Sidecars', () => {
		const picture = pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(3, '/P/IMG_1.JPG.xmp', { mime: 'application/octet-stream' }))
		const rows = infoRows(mountInfo(picture, UNDECIDED, { tags: ['Anna'], writability: 'writable' }))

		expect(rows.Sidecars).toBe('IMG_1.JPG.xmp')
		expect(Object.keys(rows)).not.toContain('Written to')
	})

	// spec: LOUPE-001.33
	it('shows Written to where it differs from Sidecars, even for a locked folder', () => {
		const picture = pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(3, '/P/IMG_1.JPG.xmp', { mime: 'application/octet-stream' }))

		expect(infoRows(mountInfo(picture, UNDECIDED, { tags: ['Anna'], writability: 'readOnly' }))['Written to']).toBe('Read only: you may not change this folder')
		expect(infoRows(mountInfo(pictureOf(listingEntry(1, '/P/IMG_1.JPG')), UNDECIDED, { tags: ['Anna'], writability: 'writable' }))['Written to']).toBe('IMG_1.JPG.xmp')
	})

	// spec: LOUPE-001.32
	it('lets a file name break only after a dot, and keeps its text whole', () => {
		const picture = pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(3, '/P/IMG_1.JPG.xmp', { mime: 'application/octet-stream' }))
		const wrapper = mountInfo(picture, UNDECIDED, { tags: ['Anna'], writability: 'writable' })
		const sidecars = wrapper.findAll('dd').find((value) => value.text() === 'IMG_1.JPG.xmp')!

		expect(sidecars.html().replaceAll(/ data-v-\w+=""/g, '')).toContain('IMG_1.<wbr>JPG.<wbr>xmp')
		expect(sidecars.classes()).toContain('loupe-info__file-name')
		expect(getComputedStyle(sidecars.element).overflowWrap).not.toBe('anywhere')
	})

	// spec: TAGS-004.8, LOUPE-001.23
	it('shows a dash for an untagged picture and has no written to row', () => {
		const wrapper = mountInfo(pictureOf(listingEntry(1, '/P/IMG_1.JPG'), listingEntry(2, '/P/IMG_1.xmp', { mime: 'application/octet-stream' })))

		expect(wrapper.find('.loupe-info__tags').text()).toBe('—')
		expect(Object.keys(infoRows(wrapper))).not.toContain('Written to')
	})
})

describe('LoupeFilmstrip', () => {
	const PICTURES = picturesOf(Array.from({ length: 30 }, (_, at) => listingEntry(at + 1, `/P/IMG_${String(at + 1).padStart(2, '0')}.JPG`)))
	const pickIMG11 = (picture: Picture<SourceEntry>) => ({ ...UNDECIDED, flag: picture.baseName === 'IMG_11' ? 'picked' as const : 'unflagged' as const })
	const mountStrip = (index: number, pinned = false, decisionOf: (picture: Picture<SourceEntry>) => Decision = pickIMG11) => mount(LoupeFilmstrip, {
		props: {
			pictures: PICTURES,
			index,
			pinned,
			decisionOf,
			seriesOf: new Map(),
			imageUrl: (fileId: number, size: number) => `/img/${fileId}/${size}`,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(1000, FILMSTRIP_THUMB)
				return () => undefined
			},
		},
	})
	const labels = (wrapper: ReturnType<typeof mountStrip>) => wrapper.findAll('.loupe-filmstrip__photo').map((button) => button.attributes('aria-label'))
	const strip = (wrapper: ReturnType<typeof mountStrip>) => wrapper.find('.loupe-filmstrip__strip').element as HTMLElement

	// spec: LOUPE-001.13, LOUPE-001.19
	it('scrolls the shown picture to the middle and renders the ones in view, marked current, with small thumbnails and flags', async () => {
		const wrapper = mountStrip(15)
		await nextTick()
		expect(strip(wrapper).scrollLeft).toBe(15 * FILMSTRIP_THUMB - (500 - FILMSTRIP_THUMB / 2))
		expect(labels(wrapper)).toEqual(PICTURES.slice(6 - FILMSTRIP_OVERSCAN, 25 + FILMSTRIP_OVERSCAN).map((picture) => picture.baseName))
		expect(wrapper.find('[aria-current="true"]').attributes('aria-label')).toBe('IMG_16')
		expect(wrapper.find('[aria-current="true"] img').attributes('src')).toBe('/img/16/256')
		expect(wrapper.findAll('.loupe-filmstrip__flag')).toHaveLength(1)
	})

	// spec: LOUPE-001.19
	it('places each picture by its index, edge to edge, from the left edge of the strip', async () => {
		const wrapper = mountStrip(0)
		await nextTick()
		const left = (label: string) => wrapper.find(`button[aria-label="${label}"]`).attributes('style')
		expect(strip(wrapper).scrollLeft).toBe(0)
		expect(left('IMG_01')).toContain('left: 0px')
		expect(left('IMG_02')).toContain(`left: ${FILMSTRIP_THUMB}px`)
	})

	// spec: LOUPE-001.19
	it('follows the shown picture and a scroll by the user', async () => {
		const wrapper = mountStrip(0)
		await nextTick()
		expect(labels(wrapper)).toHaveLength(18 + FILMSTRIP_OVERSCAN)

		await wrapper.setProps({ index: 29 })
		expect(strip(wrapper).scrollLeft).toBe(30 * FILMSTRIP_THUMB - 1000)
		expect(labels(wrapper).at(-1)).toBe('IMG_30')

		strip(wrapper).scrollLeft = 0
		await wrapper.find('.loupe-filmstrip__strip').trigger('scroll')
		expect(labels(wrapper)[0]).toBe('IMG_01')
	})

	// spec: LOUPE-001.19
	it('rings the shown picture and dims the other rejected ones, never the shown one', async () => {
		const rejectOdd = (picture: Picture<SourceEntry>) => ({ ...UNDECIDED, flag: Number(picture.baseName.slice(4)) % 2 === 1 ? 'rejected' as const : 'unflagged' as const })
		const wrapper = mountStrip(4, false, rejectOdd)
		await nextTick()
		const classes = (label: string) => wrapper.find(`button[aria-label="${label}"]`).classes()
		expect(classes('IMG_05')).toContain('loupe-filmstrip__photo--current')
		expect(classes('IMG_05')).not.toContain('loupe-filmstrip__photo--dimmed')
		expect(classes('IMG_03')).toContain('loupe-filmstrip__photo--dimmed')
		expect(classes('IMG_04')).not.toContain('loupe-filmstrip__photo--dimmed')
		expect(wrapper.findAll('.loupe-filmstrip__photo--current')).toHaveLength(1)
	})

	it('selects a tapped picture', async () => {
		const wrapper = mountStrip(0)
		await nextTick()
		await wrapper.find('button[aria-label="IMG_05"]').trigger('click')
		expect(wrapper.emitted('select')).toEqual([[4]])
	})

	// spec: LOUPE-001.20
	it('carries its own pin toggle at its edge, outside the scrolled photos', async () => {
		const wrapper = mountStrip(0)
		const pin = wrapper.find('button[aria-label="Pin filmstrip"]')
		expect(pin.attributes('aria-pressed')).toBe('false')
		expect(pin.attributes('data-tip')).toBe('Pin filmstrip')
		expect(mountStrip(0, true).find('button[aria-label="Pin filmstrip"]').attributes('data-tip')).toBe('Unpin filmstrip')
		expect(wrapper.find('.loupe-filmstrip__strip button[aria-label="Pin filmstrip"]').exists()).toBe(false)

		await pin.trigger('click')
		const pinned = mountStrip(0, true)
		await pinned.find('button[aria-label="Pin filmstrip"]').trigger('click')

		expect(wrapper.emitted('update:pinned')).toEqual([[true]])
		expect(pinned.emitted('update:pinned')).toEqual([[false]])
		expect(mountStrip(0, true).find('button[aria-label="Pin filmstrip"]').attributes('aria-pressed')).toBe('true')
	})
})

describe('LoupeTitleRow', () => {
	const mountRow = (zoom: number | null, filmstripOpen = true) => mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 6, count: 120, zoom, infoOpen: false, filmstripOpen, navigationShown: false, flagButtonsShown: true },
	})
	const button = (wrapper: ReturnType<typeof mountRow>, label: string) => wrapper.find(`button[aria-label="${label}"]`)

	it('names the picture, its position and the zoom', () => {
		expect(mountRow(null).text()).toMatch(/IMG_7\s*7 of 120/)
	})

	it('draws the zoom, info and fullscreen buttons as icons without a word', () => {
		Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
		const wrapper = mountRow(42)
		Reflect.deleteProperty(document, 'fullscreenEnabled')
		for (const label of ['Toggle fit and 100 percent', 'Toggle info panel', 'Enter fullscreen']) {
			const each = button(wrapper, label)
			expect(each.text(), label).toBe('')
			expect(each.find('svg.app-icon').exists(), label).toBe(true)
			const nc = wrapper.findAllComponents(NcButton).find((c) => c.attributes('aria-label') === label)
			expect(nc?.props('variant'), label).toBe('tertiary')
		}
	})

	it('shows the zoom button pressed while zoomed in', () => {
		expect(button(mountRow(null), 'Toggle fit and 100 percent').attributes('aria-pressed')).toBe('false')
		expect(button(mountRow(42), 'Toggle fit and 100 percent').attributes('aria-pressed')).toBe('true')
	})

	// spec: LOUPE-001.35
	it('folds fullscreen and the Nextcloud navigation into More on a phone', () => {
		Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
		vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const wrapper = mountRow(null)
		vi.unstubAllGlobals()
		Reflect.deleteProperty(document, 'fullscreenEnabled')

		expect(button(wrapper, 'Enter fullscreen').exists()).toBe(false)
		expect(button(wrapper, 'Toggle Nextcloud navigation').exists()).toBe(false)
		expect(wrapper.findComponent(LoupeMoreMenu).props()).toMatchObject({ fullscreen: false, navigationShown: false, copySettings: false, exportCopy: true })
	})

	// spec: LOUPE-001.31
	it('keeps Move, the filmstrip and the flag buttons out of the header, in its More menu', () => {
		const wrapper = mountRow(null)
		for (const label of ['Move this photo', 'Toggle filmstrip', 'Flag buttons']) {
			expect(button(wrapper, label).exists(), label).toBe(false)
		}
		expect(wrapper.findComponent(LoupeMoreMenu).props()).toEqual({ movable: true, downloadable: true, rotatable: false, downloadBusy: false, filmstripOpen: true, flagButtonsShown: true, fullscreen: null, navigationShown: null, compareWith: [], lookalikes: false, switchFrom: null, copySettings: true, exportCopy: false, infoOverlay: false, showInFolder: false })
	})

	it('emits close, the zoom toggle and the panel toggles', async () => {
		const wrapper = mountRow(null)
		await button(wrapper, 'Close loupe').trigger('click')
		await button(wrapper, 'Toggle fit and 100 percent').trigger('click')
		await button(wrapper, 'Toggle info panel').trigger('click')
		await button(wrapper, 'Toggle Nextcloud navigation').trigger('click')
		await wrapper.findComponent(LoupeMoreMenu).vm.$emit('update:filmstripOpen', false)
		await wrapper.findComponent(LoupeMoreMenu).vm.$emit('update:flagButtonsShown', false)
		expect(wrapper.emitted('close')).toHaveLength(1)
		expect(wrapper.emitted('toggleZoom')).toHaveLength(1)
		expect(wrapper.emitted('update:infoOpen')).toEqual([[true]])
		expect(wrapper.emitted('update:filmstripOpen')).toEqual([[false]])
		expect(wrapper.emitted('update:navigationShown')).toEqual([[true]])
		expect(wrapper.emitted('update:flagButtonsShown')).toEqual([[false]])
	})

	// spec: LOUPE-001.20
	it('leaves the filmstrip\'s pin to the filmstrip', () => {
		expect(button(mountRow(null), 'Pin filmstrip').exists()).toBe(false)
	})
})
