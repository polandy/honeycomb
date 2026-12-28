// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import LoupeFilmstrip from '../../../src/components/LoupeFilmstrip.vue'
import EditedThumb from '../../../src/edit/EditedThumb.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { FILMSTRIP_THUMB } from '../../../src/logic/filmstrip.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'

const PHOTO = listingEntry(1, '/P/IMG_01.JPG')
const VIDEO = listingEntry(2, '/P/clip.webm', { mime: 'video/webm' })

enableAutoUnmount(afterEach)

async function mountStrip(entries = [PHOTO, VIDEO]) {
	const wrapper = mount(LoupeFilmstrip, {
		props: {
			pictures: picturesOf(entries),
			index: 0,
			pinned: false,
			decisionOf: () => UNDECIDED,
			seriesOf: new Map(),
			imageUrl: (fileId: number, size: number, mtime?: number) => `/img/${fileId}/${size}/${mtime}`,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(1000, FILMSTRIP_THUMB)
				return () => undefined
			},
		},
	})
	await nextTick()
	return wrapper
}

const thumb = (wrapper: Awaited<ReturnType<typeof mountStrip>>, name: string) => wrapper.get(`button[aria-label="${name}"]`)

describe('LoupeFilmstrip: a thumbnail that cannot load', () => {
	// spec: LOUPE-001.47
	it('shows the video tile with its play mark for a video, and no picture', async () => {
		const wrapper = await mountStrip()

		await thumb(wrapper, 'clip').get('img').trigger('error')

		expect(thumb(wrapper, 'clip').find('img').exists()).toBe(false)
		expect(thumb(wrapper, 'clip').get('.preview-fallback__type').text()).toBe('WEBM')
		expect(thumb(wrapper, 'clip').find('.video-mark').exists()).toBe(true)
		expect(thumb(wrapper, 'IMG_01').find('.preview-fallback').exists()).toBe(false)
	})

	// spec: LOUPE-001.47
	it('shows the photo fallback without a play mark for a photo', async () => {
		const wrapper = await mountStrip()

		await thumb(wrapper, 'IMG_01').get('img').trigger('error')

		expect(thumb(wrapper, 'IMG_01').find('img').exists()).toBe(false)
		expect(thumb(wrapper, 'IMG_01').get('.preview-fallback__type').text()).toBe('JPG')
		expect(thumb(wrapper, 'IMG_01').find('.video-mark').exists()).toBe(false)
	})

	// spec: LOUPE-001.47
	it('shows no tile for a picture that loads', async () => {
		const wrapper = await mountStrip()

		for (const image of wrapper.findAll('img')) {
			await image.trigger('load')
		}

		expect(wrapper.findAll('img')).toHaveLength(2)
		expect(wrapper.find('.preview-fallback').exists()).toBe(false)
		expect(wrapper.find('.video-mark').exists()).toBe(false)
	})

	// spec: LOUPE-001.47
	it('shows the tile when an edited thumbnail cannot load its photo', async () => {
		const wrapper = await mountStrip()

		wrapper.findAllComponents(EditedThumb)[0]!.vm.$emit('unloaded')
		await nextTick()

		expect(thumb(wrapper, 'IMG_01').find('.preview-fallback').exists()).toBe(true)
	})

	// spec: LOUPE-001.47
	it('asks again when the thumbnail is tapped, and still shows that photo', async () => {
		const wrapper = await mountStrip()
		await thumb(wrapper, 'clip').get('img').trigger('error')

		await thumb(wrapper, 'clip').trigger('click')

		expect(thumb(wrapper, 'clip').find('img').exists()).toBe(true)
		expect(thumb(wrapper, 'clip').find('.preview-fallback').exists()).toBe(false)
		expect(wrapper.emitted('select')).toEqual([[1]])
	})

	// spec: LOUPE-001.47
	it('asks again once the file changed', async () => {
		const wrapper = await mountStrip()
		await thumb(wrapper, 'IMG_01').get('img').trigger('error')

		await wrapper.setProps({ pictures: picturesOf([{ ...PHOTO, mtime: PHOTO.mtime + 1 }, VIDEO]) })

		expect(thumb(wrapper, 'IMG_01').find('img').exists()).toBe(true)
		expect(thumb(wrapper, 'IMG_01').find('.preview-fallback').exists()).toBe(false)
	})
})
