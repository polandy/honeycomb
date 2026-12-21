// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import { TURN_OF } from '../../../src/shared/turn-context.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { pointer, tap } from './loupe-pointer.ts'

const imageUrl = (fileId: number, size: number) => `/img/${fileId}/${size}`
const PICTURES = picturesOf([1, 2, 3].map((id) => listingEntry(id, `/P/IMG_${id}.JPG`, { width: 3000, height: 2000 })))

/** The stage on a 1000 × 600 area, with the sources in `ready` loaded. */
async function mountStage(props: Record<string, unknown> = {}, turn: { css: string, swapsAxes: boolean } | null = null) {
	const loads: string[] = []
	let stopped = false
	const ready = reactive(new Set<string>())
	const wrapper = mount(LoupeStage, {
		props: {
			pictures: PICTURES,
			index: 1,
			imageUrl,
			load: async (src: string) => {
				loads.push(src)
			},
			ready,
			devicePixelRatio: 1,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(1000, 600)
				return () => {
					stopped = true
				}
			},
			...props,
		},
		global: turn === null ? {} : { provide: { [TURN_OF]: () => turn } },
	})
	const stage = wrapper.find('.loupe-stage')
	await wrapper.vm.$nextTick()
	return { wrapper, stage, loads, ready, stopped: () => stopped }
}

const images = (wrapper: Awaited<ReturnType<typeof mountStage>>['wrapper']) => wrapper.findAll('img')
const current = (wrapper: Awaited<ReturnType<typeof mountStage>>['wrapper']) => wrapper.find('img[alt="IMG_2"]')

describe('LoupeStage', () => {
	// spec: LOUPE-001.17
	it('pages to the next picture at once, with no transition or animation', async () => {
		const { wrapper } = await mountStage()

		await wrapper.setProps({ index: 2 })

		expect(wrapper.html()).not.toMatch(/transition|animation/)
		expect(readFileSync('src/components/LoupeStage.vue', 'utf8')).not.toMatch(/transition|animation/)
	})

	// spec: LOUPE-001.12
	it('shows the picture between its neighbours, each fitted, from the grid tier until the loupe tier loads', async () => {
		const { wrapper, ready } = await mountStage()
		expect(images(wrapper).map((image) => image.attributes('src'))).toEqual(['/img/1/1024', '/img/2/1024', '/img/3/1024'])
		expect(current(wrapper).attributes('style')).toContain('width: 900px; height: 600px')

		ready.add('/img/2/4096')
		await wrapper.vm.$nextTick()

		expect(current(wrapper).attributes('src')).toBe('/img/2/4096')
	})

	// spec: LOUPE-001.12
	it('counts the decoded sources in data-decoded, in the render that swaps the slides to them', async () => {
		const { wrapper, stage, ready } = await mountStage()
		expect(stage.attributes('data-decoded')).toBe('0')

		ready.add('/img/3/4096')
		await wrapper.vm.$nextTick()

		expect(stage.attributes('data-decoded')).toBe('1')
		expect(images(wrapper)[2]!.attributes('src')).toBe('/img/3/4096')
	})

	it('shows no neighbour beyond the first picture', async () => {
		const { wrapper } = await mountStage({ index: 0 })

		expect(images(wrapper)).toHaveLength(2)
	})

	it.each([
		['the left 30 %', 100, [['page', [-1]]]],
		['the right 30 %', 900, [['page', [1]]]],
		['the middle', 500, [['overlays', []]]],
	// spec: LOUPE-001.4
	])('pages or toggles the overlays on a tap on %s', async (_zone, x, emitted) => {
		const { wrapper, stage } = await mountStage()

		await tap(stage, x, 0)

		expect(['page', 'overlays', 'chromeFree'].flatMap((name) => (wrapper.emitted(name) ?? []).map((args) => [name, args]))).toEqual(emitted)
	})

	// spec: LOUPE-001.10
	it('toggles the chrome-free mode on a double-tap in the middle', async () => {
		const { wrapper, stage } = await mountStage()

		await tap(stage, 500, 0)
		await tap(stage, 505, 200)

		expect(wrapper.emitted('chromeFree')).toHaveLength(1)
	})

	// spec: LOUPE-001.6
	it('follows a drag and pages once it passes 22 % of the width', async () => {
		const { wrapper, stage } = await mountStage()
		await pointer(stage, 'pointerdown', { x: 600, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, time: 1000 })
		expect(wrapper.find('.loupe-stage__track').attributes('style')).toContain('translateX(-100px)')

		await pointer(stage, 'pointermove', { x: 300, time: 2000 })
		await pointer(stage, 'pointerup', { x: 300, time: 2000 })

		expect(wrapper.emitted('page')).toEqual([[1]])
		expect(wrapper.find('.loupe-stage__track').attributes('style')).toContain('translateX(0px)')
	})

	// spec: LOUPE-001.6
	it('settles back after a short, slow drag and after a cancel', async () => {
		const { wrapper, stage } = await mountStage()
		await pointer(stage, 'pointerdown', { x: 600, time: 0 })
		await pointer(stage, 'pointermove', { x: 550, time: 1000 })
		await pointer(stage, 'pointerup', { x: 550, time: 2000 })
		await pointer(stage, 'pointerdown', { x: 600, time: 3000 })
		await pointer(stage, 'pointermove', { x: 550, time: 4000 })
		await pointer(stage, 'pointercancel', { x: 550, time: 4000 })

		expect(wrapper.emitted('page')).toBeUndefined()
		expect(wrapper.find('.loupe-stage__track').attributes('style')).toContain('translateX(0px)')
	})

	// spec: LOUPE-002.4
	it('lifts the photo on a vertical drag and emits the swipe once it went far enough', async () => {
		const { wrapper, stage } = await mountStage()
		await pointer(stage, 'pointerdown', { x: 500, y: 400, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, y: 200, time: 1000 })
		expect(wrapper.find('.loupe-stage__track').attributes('style')).toContain('translateY(-200px)')

		await pointer(stage, 'pointerup', { x: 500, y: 200, time: 1000 })

		expect(wrapper.emitted('swipe')).toEqual([['up']])
		expect(wrapper.find('.loupe-stage__track').attributes('style')).toContain('translateY(0px)')
	})

	// spec: LOUPE-002.14
	it('shows the flag a release sets while lifting, faint until armed, and none once it settles', async () => {
		const { wrapper, stage } = await mountStage()
		const hint = () => wrapper.find('.loupe-swipe-hint')
		await pointer(stage, 'pointerdown', { x: 500, y: 300, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, y: 366, time: 1000 })
		expect(hint().text()).toBe('Reject')
		expect(hint().classes()).toContain('loupe-swipe-hint--rejected')
		expect(hint().classes()).not.toContain('loupe-swipe-hint--armed')
		expect(hint().attributes('style')).toContain('opacity: 0.5')

		await pointer(stage, 'pointermove', { x: 500, y: 500, time: 2000 })
		expect(hint().classes()).toContain('loupe-swipe-hint--armed')
		expect(hint().attributes('style')).toContain('opacity: 1')

		await pointer(stage, 'pointercancel', { x: 500, y: 500, time: 2000 })
		expect(hint().exists()).toBe(false)
	})

	// spec: LOUPE-002.14
	it('shows no hint for a direction the gesture setting leaves doing nothing, and none after a swipe', async () => {
		const { wrapper, stage } = await mountStage({ swipes: { up: null, down: 'picked' } })
		await pointer(stage, 'pointerdown', { x: 500, y: 400, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, y: 200, time: 1000 })
		expect(wrapper.find('.loupe-swipe-hint').exists()).toBe(false)

		await pointer(stage, 'pointermove', { x: 500, y: 600, time: 2000 })
		expect(wrapper.find('.loupe-swipe-hint').text()).toBe('Pick')
		await pointer(stage, 'pointerup', { x: 500, y: 600, time: 2000 })
		expect(wrapper.find('.loupe-swipe-hint').exists()).toBe(false)
	})

	// spec: LOUPE-001.7
	it('zooms to 100 % and back, and loads the full image while zoomed', async () => {
		const { wrapper, loads, ready } = await mountStage()
		expect(wrapper.emitted('update:zoom')).toEqual([[null]])

		;(wrapper.vm as unknown as { toggleZoom: () => void }).toggleZoom()
		await wrapper.vm.$nextTick()
		ready.add('/img/2/0')
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([100])
		expect(loads).toEqual(['/img/2/0'])
		expect(current(wrapper).attributes('src')).toBe('/img/2/0')
		;(wrapper.vm as unknown as { toggleZoom: () => void }).toggleZoom()
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([null])
	})

	// spec: LOUPE-001.8
	it('pans the zoomed photo instead of paging, and fits again on another picture', async () => {
		const { wrapper, stage } = await mountStage()
		;(wrapper.vm as unknown as { toggleZoom: () => void }).toggleZoom()
		await wrapper.vm.$nextTick()

		await pointer(stage, 'pointerdown', { x: 500, time: 0 })
		await pointer(stage, 'pointermove', { x: 300, y: 250, time: 100 })
		await pointer(stage, 'pointerup', { x: 300, y: 250, time: 200 })
		expect(current(wrapper).attributes('style')).toContain('translate(-200px, -50px)')
		expect(wrapper.emitted('page')).toBeUndefined()

		await wrapper.setProps({ index: 2 })
		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([null])
	})

	// spec: SERIES-002.3
	it('keeps the zoom and the spot on another picture with keepZoom', async () => {
		const { wrapper, stage } = await mountStage({ keepZoom: true })
		;(wrapper.vm as unknown as { toggleZoom: () => void }).toggleZoom()
		await wrapper.vm.$nextTick()
		await pointer(stage, 'pointerdown', { x: 500, time: 0 })
		await pointer(stage, 'pointermove', { x: 300, y: 250, time: 100 })
		await pointer(stage, 'pointerup', { x: 300, y: 250, time: 200 })

		await wrapper.setProps({ index: 2 })

		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([100])
		expect(wrapper.find('img[alt="IMG_3"]').attributes('style')).toContain('translate(-200px, -50px)')
	})

	// spec: LOUPE-001.7
	it('zooms with two fingers and snaps back to fit below the threshold', async () => {
		const { wrapper, stage } = await mountStage()
		await pointer(stage, 'pointerdown', { id: 1, x: 450, time: 0 })
		await pointer(stage, 'pointerdown', { id: 2, x: 550, time: 0 })
		await pointer(stage, 'pointermove', { id: 2, x: 650, time: 50 })
		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([60])
		await pointer(stage, 'pointermove', { id: 2, x: 551, time: 100 })
		await pointer(stage, 'pointerup', { id: 2, x: 551, time: 150 })
		await pointer(stage, 'pointerup', { id: 1, x: 450, time: 150 })

		expect(wrapper.emitted('update:zoom')!.at(-1)).toEqual([null])
		expect(current(wrapper).attributes('style')).toContain('scale(1)')
	})

	// spec: LOUPE-001.18
	it('keeps each neighbour one full stage width aside and hidden until a drag moves it in', async () => {
		const { wrapper, stage } = await mountStage()
		const slides = () => wrapper.findAll('.loupe-stage__slide').map((slide) => slide.attributes('style'))
		expect(slides()).toEqual([
			'transform: translateX(-100%); visibility: hidden;',
			'transform: translateX(0%);',
			'transform: translateX(100%); visibility: hidden;',
		])

		await pointer(stage, 'pointerdown', { x: 500, time: 0 })
		await pointer(stage, 'pointermove', { x: 450, time: 500 })

		expect(slides()).toEqual(['transform: translateX(-100%);', 'transform: translateX(0%);', 'transform: translateX(100%);'])
	})

	// spec: LOUPE-001.18
	it('fits a loaded photo upright when the listing gives its size unturned', async () => {
		const pictures = picturesOf([listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000, orientation: 6 })])
		const { wrapper } = await mountStage({ pictures, index: 0 })
		const image = wrapper.find('img')
		expect(image.attributes('style')).toContain('width: 900px; height: 600px')

		Object.defineProperties(image.element, { naturalWidth: { value: 400 }, naturalHeight: { value: 600 } })
		await image.trigger('load')

		expect(image.attributes('style')).toContain('width: 400px; height: 600px')
	})

	it('learns the aspect from the loaded image when the listing has none', async () => {
		const pictures = picturesOf([listingEntry(1, '/P/IMG_1.JPG')])
		const { wrapper } = await mountStage({ pictures, index: 0 })
		const image = wrapper.find('img')
		expect(image.attributes('style')).toContain('width: 900px')

		Object.defineProperties(image.element, { naturalWidth: { value: 400 }, naturalHeight: { value: 800 } })
		await image.trigger('load')

		expect(image.attributes('style')).toContain('width: 300px; height: 600px')
	})

	it('ignores a load event without a size and stops observing on unmount', async () => {
		const { wrapper, stopped } = await mountStage()
		await current(wrapper).trigger('load')
		expect(current(wrapper).attributes('style')).toContain('width: 900px')

		wrapper.unmount()

		expect(stopped()).toBe(true)
	})
})

describe('LoupeStage without a preview', () => {
	// spec: LOUPE-001.39
	it('shows the full image when the preview fails, and a No preview fallback when that fails too', async () => {
		const { wrapper } = await mountStage()

		await current(wrapper).trigger('error')
		expect(current(wrapper).attributes('src')).toBe('/img/2/0')
		await current(wrapper).trigger('error')

		expect(current(wrapper).exists()).toBe(false)
		const fallback = wrapper.find('.loupe-stage__fallback')
		expect(fallback.find('svg').exists()).toBe(true)
		expect(fallback.find('.preview-fallback__name').text()).toBe('IMG_2')
		expect(fallback.find('.preview-fallback__type').text()).toBe('JPG')
		expect(fallback.find('.preview-fallback__note').text()).toBe('No preview')
		expect(fallback.attributes('style')).toContain('width: 900px; height: 600px')
	})

	// spec: LOUPE-001.39
	it('loads a neighbour\'s full image only once it is the current picture', async () => {
		const { wrapper } = await mountStage()
		const next = () => wrapper.findAll('.loupe-stage__slide')[2]!

		await next().find('img').trigger('error')
		expect(next().find('img').exists()).toBe(false)
		expect(next().find('.loupe-stage__fallback').exists()).toBe(true)
		await wrapper.setProps({ index: 2 })

		expect(wrapper.find('img[alt="IMG_3"]').attributes('src')).toBe('/img/3/0')
	})

	// spec: LOUPE-001.39
	it('keeps the loupe tier once it loaded, even after the grid tier failed', async () => {
		const { wrapper, ready } = await mountStage()

		await current(wrapper).trigger('error')
		ready.add('/img/2/4096')
		await wrapper.vm.$nextTick()

		expect(current(wrapper).attributes('src')).toBe('/img/2/4096')
	})
})

describe('LoupeStage rotation', () => {
	// spec: LOUPE-004.2
	it('lays a quarter-turned photo out as its turned 400 × 600 shape: the element keeps its upright box and turns', async () => {
		const upright = await mountStage()
		const turned = await mountStage({}, { css: 'matrix(0, 1, -1, 0, 0, 0)', swapsAxes: true })

		const box = (wrapper: Awaited<ReturnType<typeof mountStage>>['wrapper']) => current(wrapper).attributes('style')
		expect(box(upright.wrapper)).toContain('width: 900px')
		expect(box(upright.wrapper)).toContain('height: 600px')
		expect(box(turned.wrapper)).toContain('width: 600px')
		expect(box(turned.wrapper)).toContain('height: 400px')
		expect(box(turned.wrapper)).toContain('matrix(0, 1, -1, 0, 0, 0)')
	})

	// spec: LOUPE-004.2
	it('keeps the zoom and the turn together on the current photo', async () => {
		const { wrapper } = await mountStage({}, { css: 'matrix(-1, 0, 0, -1, 0, 0)', swapsAxes: false })

		expect(current(wrapper).attributes('style')).toMatch(/translate\(0px, 0px\) scale\(1\) matrix\(-1, 0, 0, -1, 0, 0\)/)
	})
})

describe('LoupeStage on a video', () => {
	const CLIPS = picturesOf([
		listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
		listingEntry(2, '/P/clip.mp4', { mime: 'video/mp4' }),
		listingEntry(3, '/P/IMG_3.JPG', { width: 3000, height: 2000 }),
	])
	const videoUrl = (path: string) => `/dav${path}`

	// spec: LOUPE-001.45
	it('plays the current video with native controls, never by itself, over its preview as poster', async () => {
		const wrapper = mount(LoupeStage, { props: { pictures: CLIPS, index: 1, imageUrl, videoUrl, load: async () => undefined, ready: new Set<string>(), devicePixelRatio: 1, observeSize: () => () => undefined } })
		const video = wrapper.find('video')

		expect(video.attributes()).toMatchObject({ src: '/dav/P/clip.mp4', poster: '/img/2/1024', preload: 'metadata' })
		expect(video.attributes('controls')).toBeDefined()
		expect(video.attributes('playsinline')).toBeDefined()
		expect(video.attributes('autoplay')).toBeUndefined()
		expect((video.element as HTMLVideoElement).autoplay).toBe(false)
		expect(wrapper.emitted('painted')?.at(-1)).toEqual([true])
	})

	// spec: LOUPE-001.45
	it('shows a neighbouring video as its preview, not as a player, and removes the player when paging away', async () => {
		const wrapper = mount(LoupeStage, { props: { pictures: CLIPS, index: 0, imageUrl, videoUrl, load: async () => undefined, ready: new Set<string>(), devicePixelRatio: 1, observeSize: () => () => undefined } })
		expect(wrapper.find('video').exists()).toBe(false)

		await wrapper.setProps({ index: 1 })
		expect(wrapper.find('video').exists()).toBe(true)

		await wrapper.setProps({ index: 2 })
		expect(wrapper.find('video').exists()).toBe(false)
	})

	// spec: LOUPE-001.45
	it('names a video the browser cannot play and keeps the stage', async () => {
		const wrapper = mount(LoupeStage, { props: { pictures: CLIPS, index: 1, imageUrl, videoUrl, load: async () => undefined, ready: new Set<string>(), devicePixelRatio: 1, observeSize: () => () => undefined } })

		await wrapper.find('video').trigger('error')

		expect(wrapper.find('video').exists()).toBe(false)
		expect(wrapper.find('[role="status"]').text()).toContain('This browser can\'t play this video.')
	})

	// spec: LOUPE-001.45
	it('keeps a press on the player from starting a page or zoom gesture', async () => {
		const wrapper = mount(LoupeStage, { props: { pictures: CLIPS, index: 1, imageUrl, videoUrl, load: async () => undefined, ready: new Set<string>(), devicePixelRatio: 1, observeSize: () => () => undefined } })

		await wrapper.find('video').trigger('pointerdown')

		expect(wrapper.emitted('page')).toBeUndefined()
		expect(wrapper.emitted('overlays')).toBeUndefined()
	})

	// spec: LOUPE-001.45
	it('ignores a zoom attempt on a video and zooms a photo as before', async () => {
		const props = { pictures: CLIPS, imageUrl, videoUrl, load: async () => undefined, ready: new Set<string>(), devicePixelRatio: 1, observeSize: () => () => undefined }
		const video = mount(LoupeStage, { props: { ...props, index: 1 } })
		const attempt = (video.vm as unknown as { toggleZoom: () => boolean }).toggleZoom()
		await video.vm.$nextTick()

		expect(attempt).toBe(false)
		expect((video.emitted('update:zoom') ?? []).filter(([percent]) => percent !== null)).toEqual([])

		const photo = mount(LoupeStage, { props: { ...props, index: 0 } })
		expect((photo.vm as unknown as { toggleZoom: () => boolean }).toggleZoom()).toBe(true)
	})
})
