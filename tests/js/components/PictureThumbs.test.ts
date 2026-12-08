// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PictureThumbs from '../../../src/components/PictureThumbs.vue'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'

const PICTURES = picturesOf([listingEntry(1, '/P/IMG_1.JPG'), listingEntry(2, '/P/IMG_2.CR3')])

function mountThumbs() {
	return mount(PictureThumbs, {
		props: { pictures: PICTURES, action: 'Rescue', tone: 'error', imageUrl: (fileId: number, size: number) => `/img/${fileId}/${size}`, caption: () => 'Rejected' },
	})
}

describe('PictureThumbs', () => {
	// spec: DELETE-002.49
	it('shows a No preview fallback in place of an image that failed, keeping the name, caption and the tap', async () => {
		const wrapper = mountThumbs()
		const [failed, fine] = wrapper.findAll('.picture-thumbs__tile')

		await failed!.find('img').trigger('error')

		expect(failed!.find('img').exists()).toBe(false)
		expect(failed!.find('.preview-fallback svg').exists()).toBe(true)
		expect(failed!.find('.preview-fallback__type').text()).toBe('JPG')
		expect(failed!.find('.preview-fallback__note').text()).toBe('No preview')
		expect(failed!.find('.picture-thumbs__name').text()).toBe('IMG_1')
		expect(failed!.find('.picture-thumbs__caption').text()).toBe('Rejected')
		expect(fine!.find('img').attributes('src')).toBe('/img/2/256')
		expect(fine!.find('.preview-fallback').exists()).toBe(false)
		await failed!.trigger('click')
		expect(wrapper.emitted('tap')).toEqual([[PICTURES[0]]])
	})
})
