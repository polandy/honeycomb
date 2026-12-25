// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EditedMark from '../../../src/edit/EditedMark.vue'
import EditedThumb from '../../../src/edit/EditedThumb.vue'
import { logger } from '../../../src/shared/logger.ts'
import { TURN_OF } from '../../../src/shared/turn-context.ts'
import { deferred, exposed, fakeEditContext, photo, writeOf } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})
const [BRIGHT, DARK] = [writeOf(exposed(1)), writeOf(exposed(-1))]
const SQUARE = writeOf({ ...exposed(1), crop: { cx: 0, cy: 0, w: 400, h: 400, angle: 0 } })

/** A mounted thumbnail; `sources` records every source its image ever had. */
function mountThumb(edit: EditWrite | null, options: Parameters<typeof fakeEditContext>[0] = {}, props: Record<string, unknown> = {}) {
	const { context, calls } = fakeEditContext(options)
	const mounted = mountWithEdit(EditedThumb, { picture: photo(1), edit, tier: 256, visible: true, ...props }, { context })
	const { wrapper } = mounted
	const sources: string[] = []
	const note = () => (wrapper.element as Element).querySelectorAll('img').forEach((image) => {
		const source = image.getAttribute('src')!
		if (sources.at(-1) !== source) {
			sources.push(source)
		}
	})
	note()
	new MutationObserver(note).observe(wrapper.element, { subtree: true, childList: true, attributes: true })
	const source = () => (wrapper.find('img').exists() ? wrapper.get('img').attributes('src') : null)
	const loaded = () => wrapper.get('img').trigger('load')
	const settled = () => wrapper.attributes('data-settled')
	return { ...mounted, context, calls, sources, source, loaded, settled }
}

describe('EditedThumb', () => {
	// spec: EDIT-007.1, EDIT-007.10
	it('is a neutral block of the result\'s shape until the render is there, and never holds the unedited preview', async () => {
		const drawn = deferred<Blob>()
		const { wrapper, context, source, sources, settled, loaded } = mountThumb(SQUARE, { thumbs: { render: () => drawn.promise } })
		await flushPromises()
		expect([source(), settled(), wrapper.attributes('data-edit-key')]).toEqual([null, 'false', undefined])
		expect(wrapper.attributes('style')).toContain('aspect-ratio: 400 / 400')

		drawn.resolve(new Blob(['x']))
		await flushPromises()
		expect([source(), settled()]).toEqual(['blob:1', 'false'])
		await loaded()

		expect(settled()).toBe('true')
		expect(wrapper.attributes('data-edit-key')).toBe(context.thumbs.jobOf(photo(1), SQUARE, 256)!.key)
		expect(sources).toEqual(['blob:1'])
	})

	// spec: EDIT-007.5, EDIT-007.10
	it('keeps the old render for a new edit until the new one is ready', async () => {
		const second = deferred<Blob>()
		const renders = [Promise.resolve(new Blob(['x'])), second.promise]
		const { live, source, sources, settled, loaded, wrapper } = mountThumb(BRIGHT, { thumbs: { render: () => renders.shift()! } })
		await flushPromises()
		await loaded()
		const key = wrapper.attributes('data-edit-key')

		live.edit = DARK
		await flushPromises()
		expect([source(), settled(), wrapper.attributes('data-edit-key')]).toEqual(['blob:1', 'false', key])
		second.resolve(new Blob(['x']))
		await flushPromises()
		await loaded()

		expect([source(), settled()]).toEqual(['blob:2', 'true'])
		expect(wrapper.attributes('data-edit-key')).not.toBe(key)
		expect(sources).toEqual(['blob:1', 'blob:2'])
	})

	// spec: EDIT-007.5
	it('throws a render away that arrives for an old edit, and shows a kept one at once', async () => {
		const first = deferred<Blob>()
		const renders = [first.promise, Promise.resolve(new Blob(['x']))]
		const { live, source, calls } = mountThumb(BRIGHT, { thumbs: { render: () => renders.shift()! } })
		await flushPromises()
		live.edit = DARK
		await flushPromises()
		first.resolve(new Blob(['x']))
		await flushPromises()
		expect([source(), calls.thumbs]).toEqual(['blob:2', [1, -1]])

		live.edit = BRIGHT
		await flushPromises()
		expect([source(), calls.thumbs.length]).toEqual(['blob:1', 2])
	})

	it('shows nothing of the photo before when it gets another one', async () => {
		const second = deferred<Blob>()
		const renders = [Promise.resolve(new Blob(['x'])), second.promise]
		const { live, source } = mountThumb(BRIGHT, { thumbs: { render: () => renders.shift()! } })
		await flushPromises()
		expect(source()).toBe('blob:1')

		live.picture = photo(2)
		await flushPromises()

		expect(source()).toBeNull()
	})

	// spec: EDIT-007.14
	it('leaves the queue when it unmounts, and tells the queue when it comes on screen', async () => {
		const slots: (() => void)[] = []
		const thumbs = { slot: (run: () => void) => void slots.push(run) }
		const gone = mountThumb(BRIGHT, { thumbs })
		await flushPromises()
		gone.close()
		slots.splice(0).forEach((run) => run())
		await flushPromises()
		expect(gone.calls.thumbs).toEqual([])

		const { live, context, calls } = mountThumb(BRIGHT, { thumbs }, { visible: false })
		context.thumbs.request(context.thumbs.jobOf(photo(2), DARK, 256)!, false, () => undefined)
		context.thumbs.request(context.thumbs.jobOf(photo(3), writeOf(exposed(3)), 256)!, true, () => undefined)
		await flushPromises()
		live.visible = true
		await flushPromises()
		slots.splice(0).forEach((run) => run())
		await flushPromises()
		expect(calls.thumbs).toEqual([1])
	})

	it('lets go of its render when it unmounts', async () => {
		const { close, calls } = mountThumb(BRIGHT, { thumbs: { maxBytes: 1 } })
		await flushPromises()
		expect(calls.revoked).toEqual([])

		close()

		expect(calls.revoked).toEqual(['blob:1'])
	})

	// spec: EDIT-007.11
	it('shows the unedited preview, turned as the photo, where the browser cannot draw', async () => {
		const { context } = fakeEditContext({ thumbs: { render: async () => {
			throw new Error('no WebGL2')
		} } })
		const { wrapper } = mountWithEdit(EditedThumb, { picture: photo(1), edit: BRIGHT, tier: 256, visible: true }, { context, provide: { [TURN_OF as symbol]: () => ({ css: 'matrix(0, 1, -1, 0, 0, 0)', swapsAxes: true }) } })
		await flushPromises()
		await wrapper.get('img').trigger('load')

		expect(wrapper.get('img').attributes('src')).toBe('/1/256')
		expect(wrapper.get('img').attributes('style')).toContain('matrix(0, 1, -1, 0, 0, 0)')
		expect(wrapper.attributes('data-settled')).toBe('true')
	})

	it('reports a preview that does not load, also the unedited one', async () => {
		const offline = mountThumb(BRIGHT, { thumbs: { fetch: async () => {
			throw new Error('offline')
		} } })
		await flushPromises()
		expect([offline.wrapper.emitted('unloaded'), offline.source()]).toEqual([[[]], null])

		const undrawn = mountThumb(BRIGHT, { thumbs: { render: async () => {
			throw new Error('no WebGL2')
		} } })
		await flushPromises()
		await undrawn.wrapper.get('img').trigger('error')
		expect([undrawn.wrapper.emitted('unloaded'), undrawn.source()]).toEqual([[[]], null])
	})

	it('reads an edit that is only stated once it is on screen', async () => {
		const { live, calls, wrapper } = mountThumb(null, { stored: new Map([[1, exposed(1)]]) }, { visible: false })
		await flushPromises()
		expect([calls.reads, wrapper.find('img').exists()]).toEqual([[], false])

		live.visible = true
		await flushPromises()
		expect(calls.reads).toEqual(['IMG_1'])
	})
})

describe('EditedMark', () => {
	// spec: EDIT-007.3
	it('is an image named Edited, not a button', () => {
		const { wrapper } = mountWithEdit(EditedMark, {})

		expect(wrapper.attributes()).toMatchObject({ role: 'img', 'aria-label': 'Edited' })
		expect(wrapper.element.closest('button, [tabindex]') ?? wrapper.element.querySelector('button, [tabindex]')).toBeNull()
		expect(wrapper.classes()).not.toContain('edited-mark--small')
		expect(mountWithEdit(EditedMark, { small: true }).wrapper.classes()).toContain('edited-mark--small')
	})
})

describe('an unedited photo', () => {
	// spec: EDIT-007.9
	it('is the plain image its view styles, and asks the service for nothing', () => {
		const { context, calls } = fakeEditContext()
		const { wrapper } = mountWithEdit(EditedThumb, { plain: '/img/1/256', class: 'mine' }, { context })

		expect(wrapper.element.tagName).toBe('IMG')
		expect(wrapper.attributes()).toMatchObject({ src: '/img/1/256', alt: '', class: 'mine' })
		expect([calls.thumbs, calls.fetched, calls.reads]).toEqual([[], [], []])
	})
})
