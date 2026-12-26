// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ThumbPhoto } from '../../../src/edit/thumb-edits.ts'
import type { XmpCacheRow } from '../../../src/logic/xmp-cache.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, shallowRef } from 'vue'
import { useCachedThumbs, XMP_LOOKUP } from '../../../src/edit/thumb-edits.ts'
import { imageMember } from '../../../src/logic/image-tiers.ts'
import { logger } from '../../../src/shared/logger.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { fakeEditContext, SIZE } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))

const row = (fileId: number, edit: string | null): XmpCacheRow => ({ fileId, kind: 'sidecar', etag: 'e', reader: 4, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit, tags: null })
const BRIGHT = JSON.stringify({ 'crs:Exposure2012': '+1.00' })
const LEFT_HALF = JSON.stringify({ 'crs:CropAngle': '0', 'crs:CropBottom': '1', 'crs:CropLeft': '0', 'crs:CropRight': '0.5', 'crs:CropTop': '0', 'crs:HasCrop': 'True' })
const photoOf = (fileId: number, sidecarIds: number[] = [fileId + 100]): ThumbPhoto => ({ fileId, sidecarIds, folder: 'Trip', etag: 'a' })

/** A view that asks for the edits of its photos and prints what each shows. */
const View = defineComponent({
	props: { photos: { type: Array as () => readonly ThumbPhoto[], required: true } },
	setup(props) {
		const thumbOf = useCachedThumbs(() => props.photos)
		return () => h('ul', props.photos.map(({ fileId }) => {
			const thumb = thumbOf(fileId)
			return h('li', thumb === null ? 'plain' : thumb.edit === null ? 'waiting' : `${thumb.edit.settings!.values.exposure ?? 0} ${thumb.edit.settings!.crop === null ? 'whole' : 'cropped'} ${thumb.edit.size.width}`)
		}))
	},
})

const texts = (wrapper: { findAll(selector: string): { text(): string }[] }) => wrapper.findAll('li').map((each) => each.text())

function mountViews(views: ThumbPhoto[][], lookup: (ids: readonly number[]) => Promise<XmpCacheRow[]>, listEntries = vi.fn(async () => ({ entries: [] as ReturnType<typeof listingEntry>[] }))) {
	const { context } = fakeEditContext()
	Object.assign(context.app, { listEntries })
	// The listed size where there is one, as the real photo sources give it.
	context.photos.sizeOf = async (picture) => ({ width: imageMember(picture).width ?? SIZE.width, height: imageMember(picture).height ?? SIZE.height })
	const asked = vi.fn(lookup)
	const Page = defineComponent({ setup: () => () => h('div', views.map((photos) => h(View, { photos }))) })
	const { wrapper } = mountWithEdit(Page, {}, { context, provide: { [XMP_LOOKUP as symbol]: asked } })
	return { wrapper, asked, listEntries }
}

describe('the edits of photos that are not in the open folder', () => {
	// spec: EDIT-007.2
	it('are read by one request for all the sidecars of every view, and an id without a row is unedited', async () => {
		const { wrapper, asked } = mountViews([[photoOf(1), photoOf(2)], [photoOf(3, [103, 104])]], async () => [row(101, BRIGHT), row(104, BRIGHT)])
		await flushPromises()

		expect(asked.mock.calls).toEqual([[[101, 102, 103, 104]]])
		expect(texts(wrapper)).toEqual(['1 whole 600', 'plain', '1 whole 600'])
	})

	// spec: EDIT-007.2
	it('show the plain pictures and log when the request fails', async () => {
		const { wrapper } = mountViews([[photoOf(1)]], async () => Promise.reject(new Error('offline')))
		await flushPromises()

		expect(texts(wrapper)).toEqual(['plain'])
		expect(logger.warn).toHaveBeenCalledWith('Could not read the edits of thumbnails; they show the photos without them', expect.anything())
	})

	// spec: EDIT-007.9
	it('ask for nothing for an empty list and for photos without a sidecar', async () => {
		const { wrapper, asked } = mountViews([[], [photoOf(1, [])]], async () => [])
		await flushPromises()

		expect([asked.mock.calls, texts(wrapper)]).toEqual([[], ['plain']])
	})

	// spec: EDIT-007.2
	it('list the folder of a cropped photo once, to read the crop on the listed size and orientation', async () => {
		const listEntries = vi.fn(async () => ({ entries: [listingEntry(1, '/Trip/IMG_1.JPG', { width: 800, height: 400 }), listingEntry(2, '/Trip/IMG_2.JPG', { width: 800, height: 400 })] }))
		const { wrapper } = mountViews([[photoOf(1), photoOf(2)]], async () => [row(101, LEFT_HALF), row(102, LEFT_HALF)], listEntries)
		await flushPromises()

		expect(listEntries.mock.calls).toEqual([['/Trip', false]])
		expect(texts(wrapper)).toEqual(['0 cropped 800', '0 cropped 800'])
	})

	// spec: FOLDERS-005.35
	it('list the folder again once it was summarised anew, so a photo added since is found', async () => {
		const added = listingEntry(2, '/Trip/IMG_2.JPG', { width: 800, height: 400 })
		const entries = [listingEntry(1, '/Trip/IMG_1.JPG', { width: 800, height: 400 })]
		const { context } = fakeEditContext()
		Object.assign(context.app, { listEntries: async () => ({ entries: [...entries] }) })
		context.photos.sizeOf = async (picture) => ({ width: imageMember(picture).width ?? SIZE.width, height: imageMember(picture).height ?? SIZE.height })
		const { wrapper, live } = mountWithEdit(View, { photos: [{ ...photoOf(1), version: 1 }] }, { context, provide: { [XMP_LOOKUP as symbol]: async (ids: readonly number[]) => ids.map((id) => row(id, LEFT_HALF)) } })
		await flushPromises()

		entries.push(added)
		live.photos = [{ ...photoOf(1), version: 2 }, { ...photoOf(2), version: 2 }]
		await flushPromises()

		expect(texts(wrapper)).toEqual(['0 cropped 800', '0 cropped 800'])
	})

	// spec: EDIT-007.2
	it('show the plain picture of a cropped photo the listing lacks, and log it', async () => {
		const { wrapper } = mountViews([[photoOf(1)]], async () => [row(101, LEFT_HALF)])
		await flushPromises()

		expect(texts(wrapper)).toEqual(['plain'])
		expect(logger.warn).toHaveBeenCalledWith('Could not read the edit of a thumbnail; it shows the photo without it', expect.anything())
	})

	// spec: EDIT-007.9
	it('are none for a sidecar that writes only default settings', async () => {
		const { wrapper } = mountViews([[photoOf(1)]], async () => [row(101, JSON.stringify({ 'crs:Exposure2012': '0.00', 'crs:HasSettings': 'True' }))])
		await flushPromises()

		expect(texts(wrapper)).toEqual(['plain'])
	})

	// spec: EDIT-007.2
	it('are read again for a photo whose sidecars changed', async () => {
		const { context } = fakeEditContext()
		const asked = vi.fn(async (ids: readonly number[]) => ids.includes(101) ? [row(101, BRIGHT)] : [])
		const photos = shallowRef([photoOf(1, [99])])
		const Page = defineComponent({ setup: () => () => h(View, { photos: photos.value }) })
		const { wrapper } = mountWithEdit(Page, {}, { context, provide: { [XMP_LOOKUP as symbol]: asked } })
		await flushPromises()

		photos.value = [photoOf(1, [101])]
		await flushPromises()

		expect(texts(wrapper)).toEqual(['1 whole 600'])
	})

	// spec: EDIT-007.2
	it('read the sizes of a few photos at a time', async () => {
		const { context } = fakeEditContext()
		const sizing = vi.fn(() => new Promise<typeof SIZE>(() => undefined))
		context.photos.sizeOf = sizing
		const ids = [1, 2, 3, 4, 5, 6, 7]
		mountWithEdit(View, { photos: ids.map((id) => photoOf(id)) }, { context, provide: { [XMP_LOOKUP as symbol]: async () => ids.map((id) => row(id + 100, BRIGHT)) } })
		await flushPromises()

		expect(sizing).toHaveBeenCalledTimes(4)
	})

	// spec: EDIT-007.2
	it('ignore a row that is refused or of another kind', async () => {
		const { wrapper } = mountViews([[photoOf(1), photoOf(2)]], async () => [{ ...row(101, BRIGHT), state: 'refused' }, { ...row(102, BRIGHT), kind: 'embedded' }])
		await flushPromises()

		expect(texts(wrapper)).toEqual(['plain', 'plain'])
	})
})
