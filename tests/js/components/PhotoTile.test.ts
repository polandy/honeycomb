// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PhotoTile from '../../../src/components/PhotoTile.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { TURN_OF as TURN_KEY } from '../../../src/shared/turn-context.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'
import { listingEntry, pictureOf, picturesOf } from '../logic/listing-entries.ts'
import { fakeLoads, mountTile, urlFor } from './tile-loads.ts'

const MARK = TRANSLATED_MARK
const PAIR = pictureOf(listingEntry(1, '/A/IMG_0001.JPG', { mtime: 7 }), listingEntry(2, '/A/IMG_0001.CR3'))

describe('PhotoTile', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: MOVE-004.41
	it('dims a photo a move holds and marks it busy, and nothing else', () => {
		const flying = mountTile(PAIR, { inFlight: true })
		const resting = mountTile(PAIR)

		expect(flying.classes()).toContain('photo-tile--in-flight')
		expect(flying.attributes('aria-busy')).toBe('true')
		expect(resting.classes()).not.toContain('photo-tile--in-flight')
		expect(resting.attributes('aria-busy')).toBeUndefined()
	})

	// spec: GRID-001.2
	it('shows the small preview of the image member once it arrived, without alt text', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		expect(started).toEqual(['/img/1/256/7'])
		expect(wrapper.find('img').exists()).toBe(false)

		await settled('/img/1/256/7')

		expect(wrapper.find('img').attributes('src')).toBe('/img/1/256/7')
		expect(wrapper.find('img').attributes('alt')).toBe('')
		expect(wrapper.find('img').attributes('srcset')).toBeUndefined()
	})

	// spec: GRID-001.2
	it('requests the sharp tier only after the small one arrived and swaps it in once decoded', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		await settled('/img/1/256/7')
		expect(started).toEqual(['/img/1/256/7', '/img/1/1024/7'])
		expect(wrapper.find('img').attributes('src')).toBe('/img/1/256/7')

		await settled('/img/1/1024/7')

		expect(wrapper.find('img').attributes('src')).toBe('/img/1/1024/7')
	})

	it('requests the sharp tier when the tile grows past the small one', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads, size: 120 })
		await settled('/img/1/256/7')

		await wrapper.setProps({ size: 300 })

		expect(started).toEqual(['/img/1/256/7', '/img/1/1024/7'])
	})

	// spec: GRID-001.3
	it('keeps the small image when the sharp one fails to decode', async () => {
		const { loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		await settled('/img/1/256/7')

		await settled('/img/1/1024/7', 'reject')

		expect(wrapper.find('img').attributes('src')).toBe('/img/1/256/7')
	})

	// spec: GRID-001.12
	it('is a skeleton tile until its small preview arrived', async () => {
		const { loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		expect(wrapper.classes()).toContain('skeleton-tile')

		await settled('/img/1/256/7')

		expect(wrapper.classes()).not.toContain('skeleton-tile')
	})

	// spec: GRID-001.12
	it('stops being a skeleton tile and loads nothing more when its small preview fails', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })

		await settled('/img/1/256/7', 'reject')

		expect(wrapper.classes()).not.toContain('skeleton-tile')
		expect(wrapper.find('img').exists()).toBe(false)
		expect(started).toEqual(['/img/1/256/7'])
	})

	// spec: GRID-001.2
	it('loads no sharp image while the small preview is sharp enough', async () => {
		const { started, loads, settled } = fakeLoads()
		mountTile(PAIR, { loads, size: 120, devicePixelRatio: 2 })

		await settled('/img/1/256/7')

		expect(started).toEqual(['/img/1/256/7'])
	})

	// spec: GRID-001.15
	it('moves its waiting load to the front once visible and drops it when unmounted', async () => {
		const loader = { started: [] as string[], finish: [] as (() => void)[] }
		const loads = createLoadQueue((url) => new Promise<void>((resolve) => {
			loader.started.push(url)
			loader.finish.push(resolve)
		}), 1)
		loads.enqueue('busy', 0, () => undefined)
		const near = mountTile(PAIR, { loads, offscreen: true })
		const far = mountTile(pictureOf(listingEntry(3, '/A/IMG_0003.JPG', { mtime: 7 })), { loads, offscreen: true })
		const gone = mountTile(pictureOf(listingEntry(4, '/A/IMG_0004.JPG', { mtime: 7 })), { loads })

		await far.setProps({ offscreen: false })
		gone.unmount()
		loader.finish[0]!()
		await flushPromises()
		loader.finish[1]!()
		await flushPromises()

		expect(loader.started).toEqual(['busy', '/img/3/256/7', '/img/3/1024/7'])
		near.unmount()
	})

	it('starts over when the image member changes', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		await settled('/img/1/256/7')

		await wrapper.setProps({ picture: pictureOf(listingEntry(1, '/A/IMG_0001.JPG', { mtime: 8 })) })

		expect(wrapper.find('img').exists()).toBe(false)
		expect(started.at(-1)).toBe('/img/1/256/8')
	})

	// spec: GRID-001.4
	it('shows the file kind chip on a complete pair and names its extensions in its label', () => {
		const wrapper = mountTile(PAIR, { decision: UNDECIDED })

		expect(wrapper.find('.photo-tile__kind').findAll('.file-kind-chip__slot').map((slot) => slot.attributes('data-slot'))).toEqual(['RAW', 'JPG'])
		expect(wrapper.attributes('aria-label')).toBe(`IMG_0001, ${MARK}JPG+CR3 pair`)
	})

	it.each([
		['/A/IMG_0002.JPEG', 'jpg', 'file-kind-chip__slot--missing'],
		['/A/IMG_0003.NEF', 'raw', 'file-kind-chip__slot--raw'],
	// spec: GRID-001.4
	])('shows the single %s as the %s marker with neutral slots', (path, state, rawSlot) => {
		const chip = mountTile(pictureOf(listingEntry(3, path))).find('.photo-tile__kind')

		expect(chip.attributes('data-tip-state')).toBe(state)
		expect(chip.find('.file-kind-chip__slot').classes()).toContain(rawSlot)
		expect(chip.html()).not.toContain('warning')
	})

	// spec: GRID-001.5, LISTING-002.4
	// spec: GRID-001.28
	it('leaves the chip off while the grid has no RAW, but keeps the kind in the label and the chip on a RAW single', () => {
		const jpg = mountTile(pictureOf(listingEntry(3, '/A/IMG_0002.JPG')), { rawInSet: false })
		const raw = mountTile(pictureOf(listingEntry(4, '/A/IMG_0003.NEF')), { rawInSet: false })

		expect(jpg.find('.photo-tile__kind').exists()).toBe(false)
		expect(jpg.attributes('aria-label')).toBe(`IMG_0002, ${MARK}JPG only`)
		expect(raw.find('.photo-tile__kind').attributes('data-tip-state')).toBe('raw')
	})

	it('names the photo, its badge and an ambiguous name for assistive technology', () => {
		const [ambiguous] = picturesOf([listingEntry(4, '/A/x.jpg'), listingEntry(5, '/A/X.JPG')])
		const wrapper = mountTile(ambiguous!)

		expect(wrapper.attributes('aria-label')).toBe(`x, ${MARK}JPG only, ${MARK}ambiguous name`)
		expect(wrapper.find('.photo-tile__ambiguous').text()).toBe('!')
		expect(mountTile(PAIR).find('.photo-tile__ambiguous').exists()).toBe(false)
	})

	it('renders no text that bypasses the catalogue but the file names and extensions', () => {
		const wrapper = mountTile(pictureOf(listingEntry(3, '/A/IMG_0002.JPG')))

		expect(wrapper.html()).toContain(`${MARK}JPG only`)
		expect(untranslatedText(wrapper.element as Element)).toEqual([`IMG_0002, ${MARK}JPG only`])
	})
	// spec: GRID-001.4, GRID-001.6
	it('shows rating, colour label, flag and Keep RAW on the tile and in its label', () => {
		const wrapper = mountTile(PAIR, { decision: { rating: 3, colourLabel: 'green', flag: 'rejected', keepRaw: true } })

		expect(wrapper.find('.photo-tile__stars').text()).toBe('★★★')
		expect(wrapper.find('.photo-tile__colour').attributes('style')).toContain('background-color')
		expect(wrapper.find('.photo-tile__flag--rejected').exists()).toBe(true)
		expect(wrapper.find('.photo-tile__kind .file-kind-chip__slot--keep-raw').attributes('data-slot')).toBe('RAW ✓')
		expect(wrapper.attributes('aria-label')!.replaceAll(MARK, '')).toBe('IMG_0001, JPG+CR3 pair, 3 stars, Colour label: Green, Rejected, Keep RAW')
	})

	// spec: GRID-001.16
	it('puts the flag mark, colour dot and stars in one marks shade', () => {
		const wrapper = mountTile(PAIR, { decision: { rating: 2, colourLabel: 'red', flag: 'picked', keepRaw: false } })
		const marks = wrapper.find('.photo-tile__marks')

		expect(marks.find('.photo-tile__flag').exists()).toBe(true)
		expect(marks.find('.photo-tile__colour').exists()).toBe(true)
		expect(marks.find('.photo-tile__stars').exists()).toBe(true)
	})

	// spec: GRID-001.26
	it('dims a rejected picture and no other', () => {
		expect(mountTile(PAIR, { decision: { ...UNDECIDED, flag: 'rejected' } }).classes()).toContain('photo-tile--rejected')
		expect(mountTile(PAIR, { decision: { ...UNDECIDED, flag: 'picked' } }).classes()).not.toContain('photo-tile--rejected')
		expect(mountTile(PAIR, { decision: UNDECIDED }).classes()).not.toContain('photo-tile--rejected')
	})

	// spec: GRID-001.16
	it('has no marks shade without a mark', () => {
		expect(mountTile(PAIR, { decision: UNDECIDED }).find('.photo-tile__marks').exists()).toBe(false)
	})

	// spec: GRID-001.6
	it('shows no overlay for an undecided picture', () => {
		const wrapper = mountTile(PAIR, { decision: UNDECIDED })

		expect(wrapper.find('.photo-tile__stars').exists()).toBe(false)
		expect(wrapper.find('.photo-tile__colour').exists()).toBe(false)
		expect(wrapper.find('[class*="photo-tile__flag"]').exists()).toBe(false)
		expect(wrapper.find('.file-kind-chip__slot--keep-raw').exists()).toBe(false)
	})

	it('shows the selection check only in selection mode and marks a selected tile', async () => {
		const wrapper = mountTile(PAIR)
		expect(wrapper.find('.photo-tile__check').exists()).toBe(false)
		expect(wrapper.attributes('aria-selected')).toBeUndefined()

		await wrapper.setProps({ selecting: true })
		expect(wrapper.find('.photo-tile__check').exists()).toBe(true)
		expect(wrapper.attributes('aria-selected')).toBe('false')

		await wrapper.setProps({ selected: true })
		expect(wrapper.classes()).toContain('photo-tile--selected')
		expect(wrapper.attributes('aria-selected')).toBe('true')
	})

	// spec: TAGS-004.7
	it('shows a tag icon and the tag count in the marks shade and the label, nothing untagged', () => {
		const wrapper = mountTile(PAIR, { tags: 2 })

		expect(wrapper.find('.photo-tile__marks .photo-tile__tags').text()).toBe('2')
		expect(wrapper.find('.photo-tile__tags svg').exists()).toBe(true)
		expect(wrapper.attributes('aria-label')!.replaceAll(MARK, '')).toBe('IMG_0001, JPG+CR3 pair, 2 tags')
		expect(mountTile(PAIR).find('.photo-tile__tags').exists()).toBe(false)
		expect(mountTile(PAIR, { tags: 0 }).find('.photo-tile__marks').exists()).toBe(false)
	})

	// spec: XMP-003.28
	it('marks a picture whose sidecars are not saved yet in the marks shade and the label, nothing once saved', async () => {
		const wrapper = mountTile(PAIR, { unsaved: true })

		expect(wrapper.find('.photo-tile__marks .photo-tile__unsaved').exists()).toBe(true)
		expect(wrapper.attributes('aria-label')!.replaceAll(MARK, '')).toBe('IMG_0001, JPG+CR3 pair, Not saved yet')

		await wrapper.setProps({ unsaved: false })
		expect(wrapper.find('.photo-tile__marks').exists()).toBe(false)
		expect(wrapper.attributes('aria-label')!.replaceAll(MARK, '')).toBe('IMG_0001, JPG+CR3 pair')
	})
})

describe('PhotoTile shake risk', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	const shaky = pictureOf(listingEntry(5, '/A/IMG_0005.JPG', { exposure: { exposureTime: 1 / 15, focalLength: 200, focalLength35: 300, aperture: null, iso: null } }))

	// spec: SERIES-009.4
	it('shows a quiet icon and names the hint in the label for a photo at risk only', () => {
		const wrapper = mountTile(shaky)

		expect(wrapper.find('.shake-hint svg').exists()).toBe(true)
		expect(wrapper.find('.shake-hint').attributes('data-tip')).toBe(`${TRANSLATED_MARK}Shake risk`)
		expect(wrapper.attributes('aria-label')!.replaceAll(TRANSLATED_MARK, '')).toBe('IMG_0005, JPG only, Shake risk')
		expect(mountTile(PAIR).find('.shake-hint').exists()).toBe(false)
	})
})

describe('PhotoTile rotation', () => {
	// spec: LOUPE-004.2
	it('turns its image by the turn the app provides, and leaves it alone without one', async () => {
		const { loads, settled } = fakeLoads()
		const turned = mount(PhotoTile, { props: { picture: PAIR, size: 160, imageUrl: urlFor, loads, devicePixelRatio: 2 }, global: { provide: { [TURN_KEY]: () => ({ css: 'matrix(0, 1, -1, 0, 0, 0)', swapsAxes: true }) } } })
		await settled('/img/1/256/7')

		expect(turned.find('img').attributes('style')).toContain('matrix(0, 1, -1, 0, 0, 0)')
	})

	// spec: LOUPE-004.2
	it('has no transform for a photo that is not turned', async () => {
		const { loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		await settled('/img/1/256/7')

		expect(wrapper.find('img').attributes('style')).toBeUndefined()
	})
})

describe('PhotoTile on a video', () => {
	const CLIP = pictureOf(listingEntry(5, '/A/clip.mp4', { mime: 'video/mp4' }))

	// spec: GRID-001.41
	it('shows a play mark and the duration once read, and no file kind chip', async () => {
		const read: string[] = []
		const wrapper = mountTile(CLIP, {
			videoUrl: (path: string) => `/dav${path}`,
			readDuration: async (url: string) => {
				read.push(url)
				return 7
			},
		})
		await flushPromises()

		expect(read).toEqual(['/dav/A/clip.mp4'])
		expect(wrapper.find('.photo-tile__video').text()).toBe('0:07')
		expect(wrapper.find('.photo-tile__video .app-icon').exists()).toBe(true)
		expect(wrapper.find('.photo-tile__kind').exists()).toBe(false)
		expect(wrapper.attributes('aria-label')).toContain('0:07')
	})

	// spec: GRID-001.41
	it('reads no WebDAV duration and shows no play mark on a source tile, which keeps its own badge', async () => {
		const read: string[] = []
		const wrapper = mountTile(CLIP, {
			badges: { label: 'Video', pills: [] },
			readDuration: async (url: string) => {
				read.push(url)
				return 7
			},
		})
		await flushPromises()

		expect(read).toEqual([])
		expect(wrapper.find('.photo-tile__video').exists()).toBe(false)
	})

	// spec: GRID-001.41
	it('shows the play mark without a duration when the metadata cannot be read', async () => {
		const wrapper = mountTile(CLIP, { readDuration: async () => null })
		await flushPromises()

		expect(wrapper.find('.photo-tile__video').text()).toBe('')
		expect(wrapper.find('.photo-tile__video .app-icon').exists()).toBe(true)
	})

	// spec: GRID-001.41
	it('reads no duration while the tile is only near the viewport, nor for a photo', async () => {
		const read: string[] = []
		const readDuration = async (url: string) => {
			read.push(url)
			return 7
		}
		mountTile(CLIP, { readDuration, offscreen: true })
		mountTile(PAIR, { readDuration })
		await flushPromises()

		expect(read).toEqual([])
	})

	// spec: GRID-001.41
	it('shows the no-preview state with the play mark when the preview fails', async () => {
		const { loads, settled } = fakeLoads()
		const wrapper = mountTile(CLIP, { loads, readDuration: async () => null })

		await settled('/img/5/256/1000', 'reject')

		expect(wrapper.find('.photo-tile__failed').exists()).toBe(true)
		expect(wrapper.find('.photo-tile__video').exists()).toBe(true)
	})
})
