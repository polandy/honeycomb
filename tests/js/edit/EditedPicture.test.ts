// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSettings } from '../../../src/logic/edit/schema.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import EditedPicture from '../../../src/edit/EditedPicture.vue'
import EditPreview from '../../../src/edit/EditPreview.vue'
import { EditingUnavailableError, TextureTooLargeError } from '../../../src/edit/webgl-support.ts'
import { logger } from '../../../src/shared/logger.ts'
import { DARK_STATS, deferred, exposed, fakeEditContext, photo, sourceNamed, writeOf } from './edit-fakes.ts'
import { fakeStageSize, mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})
const CROPPED: EditSettings = { values: {}, grayscale: false, crop: { cx: 0, cy: 0, w: 200, h: 200, angle: 0 } }

describe('EditedPicture', () => {
	function mountPicture(props: Record<string, unknown> = {}, fake: Parameters<typeof fakeEditContext>[0] = {}) {
		const { context, calls } = fakeEditContext(fake)
		return { ...mountWithEdit(EditedPicture, { picture: photo(1), edit: writeOf(exposed(1)), name: 'IMG_1', current: true, ...props }, { context }), calls }
	}

	it('is a named canvas that draws the small preview first, then the sharp one, and frees each it replaces', async () => {
		const { wrapper, calls, close } = mountPicture()
		expect(wrapper.attributes()).toMatchObject({ role: 'img', 'aria-label': 'IMG_1', 'data-painted': 'false' })
		await flushPromises()

		expect(wrapper.attributes('data-painted')).toBe('true')
		expect(calls.loads).toHaveLength(2)
		expect(calls.painted).toEqual([JSON.stringify(exposed(1)), JSON.stringify(exposed(1))])
		expect(calls.closed).toEqual([calls.loads[0]])
		close()
		expect(calls.closed).toEqual(calls.loads)
	})

	it('loads only the small preview of a neighbour, and the sharp one once it is the shown photo', async () => {
		const { live, calls } = mountPicture({ current: false })
		await flushPromises()
		expect(calls.loads).toHaveLength(1)

		live.current = true
		await flushPromises()
		expect(calls.loads).toHaveLength(2)
	})

	it('keeps the sharp preview when another photo becomes the shown one', async () => {
		const { live, calls } = mountPicture()
		await flushPromises()
		expect(calls.loads).toHaveLength(2)

		live.current = false
		await flushPromises()
		expect(calls.loads).toHaveLength(2)
		expect(calls.closed).toEqual([calls.loads[0]])
	})

	it('draws another edit on the pixels it has', async () => {
		const { live, calls } = mountPicture()
		await flushPromises()
		live.edit = writeOf(exposed(-1))
		await flushPromises()

		expect(calls.loads).toHaveLength(2)
		expect(calls.painted.at(-1)).toBe(JSON.stringify(exposed(-1)))
	})

	it('keeps the small preview when the device cannot take the sharp one, also for the next edit', async () => {
		const drawn: [string, number | undefined][] = []
		const closed: string[] = []
		const names = new Map<unknown, string>()
		const { live, calls, wrapper } = mountPicture({}, {
			load: async (_name, url) => {
				const source = sourceNamed(url, closed)
				names.set(source, url)
				return source
			},
			painter: {
				accepts: (source) => !names.get(source)!.endsWith('loupe'),
				prepare: async () => undefined,
				pixels: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
				paint: (_target, source, settings) => void drawn.push([names.get(source)!, settings.values.exposure]),
				measure: () => DARK_STATS,
			},
		})
		await flushPromises()
		live.edit = writeOf(exposed(-1))
		await flushPromises()

		expect(drawn).toEqual([['IMG_1/preview', 1], ['IMG_1/preview', -1]])
		expect(calls.loads).toEqual(['IMG_1/preview', 'IMG_1/loupe'])
		expect(closed).toEqual(['IMG_1/loupe'])
		expect(wrapper.emitted('undrawn')).toBeUndefined()
	})

	// spec: EDIT-007.15
	it('is drawn once the device is ready, and not at all when another photo came meanwhile', async () => {
		const ready = deferred<undefined>()
		const closed: string[] = []
		const drawn: string[] = []
		const names = new Map<unknown, string>()
		const { live, wrapper } = mountPicture({ current: false }, {
			load: async (name) => {
				const source = sourceNamed(name, closed)
				names.set(source, name)
				return source
			},
			painter: {
				accepts: () => true,
				prepare: () => ready.promise,
				pixels: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
				paint: (_target, source) => void drawn.push(names.get(source)!),
				measure: () => DARK_STATS,
			},
		})
		await flushPromises()
		expect([wrapper.attributes('data-painted'), drawn]).toEqual(['false', []])

		live.picture = photo(2)
		await flushPromises()
		ready.resolve(undefined)
		await flushPromises()
		expect(drawn).toEqual(['IMG_2'])
		expect(closed).toEqual(['IMG_1'])
	})

	// spec: EDIT-007.15
	it('is drawn with the edit that came while the device got ready', async () => {
		const ready = deferred<undefined>()
		const drawn: (number | undefined)[] = []
		const { live, wrapper } = mountPicture({ current: false }, { painter: {
			accepts: () => true,
			prepare: () => ready.promise,
			pixels: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
			paint: (_target, _source, settings) => void drawn.push(settings.values.exposure),
			measure: () => DARK_STATS,
		} })
		await flushPromises()
		live.edit = writeOf(exposed(-1))
		await flushPromises()
		ready.resolve(undefined)
		await flushPromises()

		expect(drawn).toEqual([-1])
		expect(wrapper.attributes('data-painted')).toBe('true')
	})

	it('waits blank for an edit that is not read yet', async () => {
		const { live, wrapper, calls } = mountPicture({ edit: null })
		await flushPromises()
		expect([wrapper.attributes('data-painted'), calls.loads]).toEqual(['false', []])

		live.edit = writeOf(exposed(1))
		await flushPromises()
		expect(wrapper.attributes('data-painted')).toBe('true')
	})

	it('drops a load that the next photo overtook', async () => {
		const first = deferred<ReturnType<typeof sourceNamed>>()
		const closed: string[] = []
		const { live, wrapper, calls } = mountPicture({}, { load: (name) => (name === 'IMG_1' ? first.promise : Promise.resolve(sourceNamed(name, closed))) })
		live.picture = photo(2)
		await flushPromises()
		const painted = calls.painted.length
		first.resolve(sourceNamed('late', closed))
		await flushPromises()

		expect(closed).toContain('late')
		expect(calls.painted).toHaveLength(painted)
		expect(wrapper.attributes('data-painted')).toBe('true')
	})

	// spec: EDIT-007.11
	it.each([
		['has no WebGL2', new EditingUnavailableError('no context'), 1],
		['cannot take this one photo', new TextureTooLargeError(9000, 4096), 0],
		['did not get the photo', new Error('offline'), 0],
	])('says that the device cannot show edits only when it cannot at all: it %s', async (_what, error, said) => {
		const { calls, wrapper } = mountPicture({}, { load: async () => {
			throw error
		} })
		await flushPromises()

		expect(wrapper.emitted('undrawn')).toHaveLength(1)
		expect(calls.notShown).toHaveLength(said)
	})

	it('says that it could not draw, but keeps a small preview it has', async () => {
		const { wrapper } = mountPicture({}, { load: async () => {
			throw new Error('gone')
		} })
		await flushPromises()
		expect(wrapper.emitted('undrawn')).toEqual([[writeOf(exposed(1))]])

		let loads = 0
		const kept = mountPicture({}, { load: async (_name, url) => {
			loads += 1
			if (loads > 1) {
				throw new Error('gone')
			}
			return sourceNamed(url)
		} })
		await flushPromises()
		expect(kept.wrapper.emitted('undrawn')).toBeUndefined()
		expect(kept.wrapper.attributes('data-painted')).toBe('true')
	})
})

describe('the loupe\'s stage with edited photos', () => {
	const PICTURES = [photo(1), photo(2), photo(3)]
	async function mountStage(stored: Map<number, EditSettings>, fake: Parameters<typeof fakeEditContext>[0] = {}, pictures = PICTURES) {
		const { context, calls } = fakeEditContext({ stored, ...fake })
		const loads: string[] = []
		const mounted = mountWithEdit(LoupeStage, { pictures, index: 1, imageUrl: (id: number, size: number) => `/${id}/${size}`, load: async (url: string) => void loads.push(url), ready: new Set(), devicePixelRatio: 1, observeSize: fakeStageSize(1000, 600).observeSize }, { context })
		await flushPromises()
		return { ...mounted, context, calls, loads }
	}

	// spec: EDIT-004.9
	it('draws the edited photo in the image\'s place and leaves the others as they are', async () => {
		const { wrapper } = await mountStage(new Map([[2, exposed(1)]]))

		expect(wrapper.findAll('img').map((image) => image.attributes('src'))).toEqual(['/1/1024', '/3/1024'])
		const canvas = wrapper.get('canvas')
		expect(canvas.attributes('aria-label')).toBe('IMG_2')
		expect(canvas.attributes('style')).toContain('width: 900px; height: 600px')
	})

	it('gives a cropped photo the shape of its crop', async () => {
		const { wrapper } = await mountStage(new Map([[2, CROPPED]]))

		expect(wrapper.get('canvas').attributes('style')).toContain('width: 600px; height: 600px')
	})

	it('never flashes the unedited photo while a stated edit is still read', async () => {
		const answer = deferred<{ edit: ReturnType<typeof writeOf> }>()
		const { wrapper } = await mountStage(new Map([[2, exposed(1)]]), { read: async () => answer.promise })
		expect(wrapper.get('canvas').attributes('data-painted')).toBe('false')
		expect(wrapper.find('img[alt="IMG_2"]').exists()).toBe(false)

		answer.resolve({ edit: writeOf(exposed(1)) })
		await flushPromises()
		expect(wrapper.get('canvas').attributes('data-painted')).toBe('true')
	})

	it('reads the edits of the shown photo and of those beside it, each once', async () => {
		const { live, calls } = await mountStage(new Map(), {}, [1, 2, 3, 4, 5].map((id) => photo(id)))
		expect(calls.reads).toEqual(['IMG_1', 'IMG_2', 'IMG_3'])

		live.index = 3
		await flushPromises()
		expect(calls.reads).toEqual(['IMG_1', 'IMG_2', 'IMG_3', 'IMG_4', 'IMG_5'])
	})

	it('shows the photo without its edit where that cannot be drawn', async () => {
		const { wrapper } = await mountStage(new Map([[2, exposed(1)]]), { load: async () => {
			throw new Error('no WebGL2')
		} })

		expect(wrapper.find('canvas').exists()).toBe(false)
		expect(wrapper.find('img[alt="IMG_2"]').exists()).toBe(true)
	})
})

describe('EditPreview', () => {
	const preview = (stored: Map<number, EditSettings>) => {
		const { context } = fakeEditContext({ stored })
		return { context, ...mountWithEdit(EditPreview, { picture: photo(1), size: { width: 300, height: 300 }, imageUrl: (id: number, size: number) => `/${id}/${size}` }, { context }) }
	}

	it('shows the photo, or its edit in the shape of the crop, or nothing while a stated edit is unread', async () => {
		expect(preview(new Map()).wrapper.get('img').attributes('alt')).toBe('IMG_1')

		const { wrapper, context } = preview(new Map([[1, CROPPED]]))
		expect([wrapper.find('img').exists(), wrapper.find('canvas').exists()]).toEqual([false, false])
		await context.edits.load(photo(1))
		await flushPromises()
		expect(wrapper.get('canvas').attributes('style')).toContain('width: 300px; height: 300px')
	})
})
