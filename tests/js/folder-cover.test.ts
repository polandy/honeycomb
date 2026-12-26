// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'
import type { ObserveNear } from '../../src/shared/observe-near.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FolderCover from '../../src/components/FolderCover.vue'
import { XMP_LOOKUP } from '../../src/edit/thumb-edits.ts'
import { deferred, fakeEditContext } from './edit/edit-fakes.ts'
import { mountWithEdit, runFrames, withFrames } from './edit/mount-edit.ts'

withFrames()

/** A cover that is on screen from the start. */
const atOnce: ObserveNear = (_target, _root, onNear) => {
	onNear()
	return () => undefined
}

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

	function edited(options: { answer?: () => Promise<void>, observeNear?: ObserveNear | undefined } = {}) {
		const { answer = async () => undefined } = options
		const observeNear = 'observeNear' in options ? options.observeNear : atOnce
		const asked: number[][] = []
		const lookup = async (ids: readonly number[]) => {
			asked.push([...ids])
			await answer()
			return ids.map(rowOf)
		}
		const { context } = fakeEditContext()
		const mounted = mountWithEdit(FolderCover, { previews: EDITED, done: false, imageUrl, ...(observeNear === undefined ? {} : { observeNear }) }, { context, provide: { [XMP_LOOKUP]: lookup } })
		return { ...mounted, asked }
	}

	const sources = (wrapper: ReturnType<typeof edited>['wrapper']) => wrapper.findAll('img').map((each) => each.attributes('src'))
	const PLAIN = ['/p/1/256/11', '/p/2/256/22']
	const without = (version: number) => EDITED.map((preview) => ({ ...preview, sidecarIds: [], version }))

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

	// spec: FOLDERS-005.35
	it('shows the plain picture once its preview lost every sidecar, and the edit again when one returns', async () => {
		const { wrapper, live } = edited()
		await settle()

		live.previews = without(2)
		await settle()
		expect(sources(wrapper)).toEqual(PLAIN)

		live.previews = EDITED
		await settle()
		expect(sources(wrapper)[0]).toMatch(/^blob:/)
	})

	// spec: FOLDERS-005.35
	it('ignores a late answer for sidecars the preview has lost', async () => {
		const answer = deferred<void>()
		const { wrapper, live } = edited({ answer: () => answer.promise })
		await settle()

		live.previews = without(2)
		await settle()
		answer.resolve()
		await settle()

		expect(sources(wrapper)).toEqual(PLAIN)
	})

	// spec: FOLDERS-005.35
	it('shows the plain picture when reading anew fails, and still once the sidecars are gone', async () => {
		let failing = false
		const { wrapper, live } = edited({ answer: async () => {
			if (failing) {
				throw new Error('offline')
			}
		} })
		await settle()

		failing = true
		live.previews = EDITED.map((preview) => ({ ...preview, version: 2 }))
		await settle()
		expect(sources(wrapper)).toEqual(PLAIN)

		live.previews = without(3)
		await settle()
		expect(sources(wrapper)).toEqual(PLAIN)
	})

	// spec: EDIT-007.15
	it('stops observing for good at the first time it is near', async () => {
		const observers: { observed: number, connected: boolean, see: (isIntersecting: boolean) => void }[] = []
		vi.stubGlobal('IntersectionObserver', class {
			readonly state: typeof observers[number]

			constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
				this.state = { observed: 0, connected: false, see: (isIntersecting) => callback([{ isIntersecting }]) }
				observers.push(this.state)
			}

			observe() {
				this.state.observed++
				this.state.connected = true
			}

			unobserve() {}

			disconnect() {
				this.state.connected = false
			}
		})
		const { asked } = edited({ observeNear: undefined })
		observers[0]!.see(false)
		await settle()
		expect([asked, observers[0]!.connected]).toEqual([[], true])

		observers[0]!.see(true)
		await settle()

		expect(asked).toEqual([[101]])
		expect(observers.map(({ observed, connected }) => [observed, connected])).toEqual([[1, false]])
	})

	// spec: EDIT-007.15
	it('reads no edit before the cover comes near the view', async () => {
		let near = (): void => undefined
		const { wrapper, asked } = edited({ observeNear: (_target, _root, onNear) => {
			near = onNear
			return () => undefined
		} })
		await settle()
		expect(asked).toEqual([])

		near()
		await settle()
		expect(asked).toEqual([[101]])
		expect(sources(wrapper)[0]).toBe('blob:1')
	})
})
