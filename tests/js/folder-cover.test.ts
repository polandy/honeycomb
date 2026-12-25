// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderCover from '../../src/components/FolderCover.vue'
import { XMP_LOOKUP } from '../../src/edit/thumb-edits.ts'
import { fakeEditContext } from './edit/edit-fakes.ts'
import { mountWithEdit, runFrames, withFrames } from './edit/mount-edit.ts'

withFrames()

const imageUrl = (fileId: number | string, size: number, mtime: number) => `/p/${fileId}/${size}/${mtime}`
const PREVIEWS = [1, 2, 3].map((fileId) => ({ fileId, mtime: fileId * 11, sidecarIds: [], folder: '/Photos', version: 0 }))

function cover(count: number, done = false) {
	return mount(FolderCover, { props: { previews: PREVIEWS.slice(0, count), done, imageUrl } })
}

describe('FolderCover', () => {
	// spec: FOLDERS-007.18
	it('shows a lazy thumbnail of the small tier for each preview', () => {
		const images = cover(3).findAll('img')

		expect(images.map((each) => each.attributes('src'))).toEqual(['/p/1/256/11', '/p/2/256/22', '/p/3/256/33'])
		expect(images.every((each) => each.attributes('loading') === 'lazy' && each.attributes('alt') === '')).toBe(true)
	})

	// spec: IMMICH-005.6
	it('shows one given image in place of the previews and the icon when it fails', async () => {
		const wrapper = mount(FolderCover, { props: { previews: PREVIEWS, done: false, imageUrl, src: '/cover.jpg' } })

		expect(wrapper.findAll('img').map((each) => each.attributes('src'))).toEqual(['/cover.jpg'])
		await wrapper.find('img').trigger('error')
		expect(wrapper.find('img').exists()).toBe(false)
		expect(wrapper.find('.folder-cover__icon').exists()).toBe(true)
	})

	// spec: FOLDERS-007.18
	it('lays out one, two and three previews differently', () => {
		expect([1, 2, 3].map((count) => cover(count).classes())).toEqual([
			expect.arrayContaining(['folder-cover--1']),
			expect.arrayContaining(['folder-cover--2']),
			expect.arrayContaining(['folder-cover--3']),
		])
	})

	// spec: FOLDERS-007.18
	it('shows the folder icon without previews and the check icon when done', () => {
		expect(cover(0).find('img').exists()).toBe(false)
		expect(cover(0).find('.folder-cover__icon').exists()).toBe(true)
		expect(cover(0).find('svg').html()).not.toBe(cover(0, true).find('svg').html())
	})

	// spec: FOLDERS-007.18
	it('drops a preview that fails and shows the icon once all failed', async () => {
		const wrapper = cover(3)
		await wrapper.findAll('img')[1]!.trigger('error')

		expect(wrapper.findAll('img').map((each) => each.attributes('src'))).toEqual(['/p/1/256/11', '/p/3/256/33'])
		expect(wrapper.classes()).toContain('folder-cover--2')

		for (const image of wrapper.findAll('img')) {
			await image.trigger('error')
		}
		expect(wrapper.find('img').exists()).toBe(false)
		expect(wrapper.find('.folder-cover__icon').exists()).toBe(true)
	})

	// spec: FOLDERS-007.18
	it('keeps a check mark over the cover of a done folder', () => {
		expect(cover(2, true).find('.folder-cover__done').exists()).toBe(true)
		expect(cover(2).find('.folder-cover__done').exists()).toBe(false)
	})
})

describe('FolderCover with an edited photo', () => {
	const BRIGHT = JSON.stringify({ 'crs:Exposure2012': '+1.00' })
	const rowOf = (fileId: number): XmpCacheRow => ({ fileId, kind: 'sidecar', etag: 'e', reader: 4, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit: BRIGHT, tags: null })
	const EDITED = [{ fileId: 1, mtime: 11, sidecarIds: [101], folder: '/Photos', version: 1 }, { fileId: 2, mtime: 22, sidecarIds: [], folder: '/Photos', version: 1 }]

	function edited(done = false) {
		const asked: number[][] = []
		const lookup = async (ids: readonly number[]) => {
			asked.push([...ids])
			return ids.map(rowOf)
		}
		const { context, calls } = fakeEditContext()
		const mounted = mountWithEdit(FolderCover, { previews: EDITED, done, imageUrl }, { context, provide: { [XMP_LOOKUP]: lookup } })
		return { ...mounted, asked, calls }
	}

	const settle = async () => {
		await flushPromises()
		runFrames()
		await flushPromises()
	}

	// spec: EDIT-007.2
	it('renders the edit of a picture with a sidecar, without the mark, and leaves the others plain', async () => {
		const { wrapper, asked } = edited()
		await settle()

		expect(asked).toEqual([[101]])
		expect(wrapper.findAll('img').map((each) => each.attributes('src'))).toEqual(['blob:1', '/p/2/256/22'])
		expect(wrapper.findAll('[role="img"]')).toHaveLength(0)
	})

	// spec: EDIT-007.2
	it('drops an edited picture whose render does not load', async () => {
		const { wrapper } = edited()
		await settle()

		await wrapper.find('.edited-thumb img').trigger('error')

		expect(wrapper.findAll('img').map((each) => each.attributes('src'))).toEqual(['/p/2/256/22'])
		expect(wrapper.classes()).toContain('folder-cover--1')
	})

	// spec: EDIT-007.2, FOLDERS-005.35
	it('reads the edits again once the folder was summarised anew', async () => {
		const { asked, live } = edited()
		await settle()

		live.previews = EDITED.map((preview) => ({ ...preview, version: 2 }))
		await settle()

		expect(asked).toEqual([[101], [101]])
	})
})
