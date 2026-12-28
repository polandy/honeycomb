// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoupeFilmstrip from '../../../src/components/LoupeFilmstrip.vue'
import PhotoTile from '../../../src/components/PhotoTile.vue'
import { useEditSession } from '../../../src/edit/use-edit-session.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { FILMSTRIP_THUMB } from '../../../src/logic/filmstrip.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, failureOf, fakeEditContext, photo, writeOf } from '../edit/edit-fakes.ts'
import { mountWithEdit, withFrames } from '../edit/mount-edit.ts'
import { fakeLoads, urlFor } from './tile-loads.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})
const BRIGHT = writeOf(exposed(1))
const PICTURE = photo(1)
type Options = Parameters<typeof fakeEditContext>[0]

/** A tile over the plain loads the test settles, with the thumbnails' own calls recorded. */
function mountTile(options: Options = {}, props: Record<string, unknown> = {}, picture: Picture<ListingEntry> = PICTURE) {
	const { context, calls } = fakeEditContext(options)
	const plain = fakeLoads()
	const mounted = mountWithEdit(PhotoTile, { picture, size: 160, imageUrl: urlFor, loads: plain.loads, devicePixelRatio: 1, ...props }, { context })
	const source = () => (mounted.wrapper.find('img').exists() ? mounted.wrapper.get('img').attributes('src') : null)
	const label = () => mounted.wrapper.attributes('aria-label')!
	const isMarked = () => mounted.wrapper.find('.photo-tile__edited').exists()
	return { ...mounted, context, calls, plain, source, label, isMarked }
}

describe('a tile of an edited photo', () => {
	// spec: EDIT-007.1, EDIT-007.3
	it('shows the render and the mark, its name ends in ", edited", and it never loads the plain preview itself', async () => {
		const { wrapper, plain, source, label } = mountTile({ stated: new Map([[1, BRIGHT]]) })
		await flushPromises()

		expect([source(), plain.started]).toEqual(['blob:1', []])
		expect(label()).toMatch(/, edited$/)
		expect(wrapper.get('.photo-tile__edited').attributes()).toMatchObject({ role: 'img', 'aria-label': 'Edited' })
		expect(wrapper.classes()).not.toContain('skeleton-tile')
	})

	// spec: EDIT-007.9
	it('without an edit is the plain picture: nothing is asked for and nothing is rendered', async () => {
		const { calls, plain, source, label, isMarked } = mountTile()
		await plain.settled('/img/1/256/1000')

		expect(source()).toBe('/img/1/256/1000')
		expect([calls.fetched, calls.thumbs, calls.reads]).toEqual([[], [], []])
		expect([isMarked(), label().includes('edited')]).toEqual([false, false])
	})

	// spec: EDIT-007.6
	it('is the plain preview without the mark after a reset, renders nothing for it, and undo brings the kept render back', async () => {
		const { context, calls, plain, source, isMarked } = mountTile({ stated: new Map([[1, BRIGHT]]) })
		await flushPromises()

		context.edits.put(PICTURE, writeOf(null))
		await flushPromises()
		await plain.settled('/img/1/256/1000')
		expect([source(), isMarked(), calls.thumbs]).toEqual(['/img/1/256/1000', false, [1]])
		context.edits.put(PICTURE, BRIGHT)
		await flushPromises()

		expect([source(), isMarked(), calls.thumbs]).toEqual(['blob:1', true, [1]])
	})

	// spec: EDIT-007.5
	it('follows an edit put in by paste, Copy to next, undo or redo, and the saved one when the save failed', async () => {
		const { context, calls, source } = mountTile({ stated: new Map([[1, BRIGHT]]) })
		await flushPromises()
		const pasted = writeOf(exposed(-1))

		context.edits.put(PICTURE, pasted)
		await flushPromises()
		expect([source(), calls.thumbs]).toEqual(['blob:2', [1, -1]])
		context.edits.takeBack(PICTURE, pasted)
		await flushPromises()

		expect([source(), calls.thumbs.length]).toEqual(['blob:1', 2])
	})

	// spec: EDIT-007.5
	it('shows the new edit while Done still saves it, and the last saved one when that fails', async () => {
		const answer = deferred<ReturnType<typeof failureOf>[]>()
		const { context, source } = mountTile({ stored: new Map([[1, exposed(1)]]), stated: new Map([[1, BRIGHT]]), write: () => answer.promise })
		const session = useEditSession({ context, picture: () => PICTURE, next: () => null, saved: () => undefined, say: () => () => undefined, sayError: () => () => undefined })
		await flushPromises()
		expect(source()).toBe('blob:1')
		session.session.change('exposure', -2)

		const saving = session.save()
		await flushPromises()
		expect(source()).toBe('blob:2')
		answer.resolve([failureOf(PICTURE, 'locked')])
		expect(await saving).toBe(false)
		await flushPromises()

		expect(source()).toBe('blob:1')
	})

	// spec: EDIT-007.5
	it('shows the new edit of the photo that stepping on inside Edit saved', async () => {
		const { context, source, calls } = mountTile({ stored: new Map([[1, exposed(1)]]), stated: new Map([[1, BRIGHT]]) })
		const session = useEditSession({ context, picture: () => PICTURE, next: () => () => undefined, saved: () => undefined, say: () => () => undefined, sayError: () => () => undefined })
		await flushPromises()
		session.session.change('exposure', -2)

		await session.step(1)
		await flushPromises()

		expect([source(), calls.thumbs]).toEqual(['blob:2', [1, -2]])
	})

	// spec: EDIT-007.11
	it('keeps the mark over the unedited preview where the browser cannot draw', async () => {
		const { source, isMarked, wrapper } = mountTile({ stated: new Map([[1, BRIGHT]]), thumbs: { render: async () => {
			throw new Error('no WebGL2')
		} } })
		await flushPromises()

		expect([source(), isMarked()]).toEqual(['/1/256', true])
		expect(wrapper.classes()).not.toContain('photo-tile--failed')
	})

	// spec: GRID-001.23
	it('shows the tile\'s error state when the preview does not load, and the edit after a retry', async () => {
		let isOffline = true
		const { live, wrapper, source } = mountTile({ stated: new Map([[1, BRIGHT]]), thumbs: { fetch: async () => {
			if (isOffline) {
				throw new Error('offline')
			}
		} } })
		await flushPromises()
		expect(wrapper.classes()).toContain('photo-tile--failed')
		expect(wrapper.emitted('imageFailed')).toEqual([[true]])

		isOffline = false
		live.retry = 1
		await flushPromises()

		expect(wrapper.classes()).not.toContain('photo-tile--failed')
		expect(source()).toBe('blob:1')
	})

	// spec: GRID-001.20
	it('shows the edit and the mark beside the lock in a folder the user may only read', async () => {
		const { wrapper, source } = mountTile({ stated: new Map([[1, BRIGHT]]) }, { readOnly: true })
		await flushPromises()

		expect(source()).toBe('blob:1')
		expect(wrapper.findAll('.photo-tile__lock ~ .photo-tile__edited')).toHaveLength(1)
		expect(wrapper.findAll('button')).toHaveLength(0)
	})

	it('waits as a placeholder with the mark for an edit the cache only states', async () => {
		const answer = deferred<{ edit: typeof BRIGHT }>()
		const { source, isMarked, plain } = mountTile({ stored: new Map([[1, exposed(1)]]), read: () => answer.promise })
		await flushPromises()
		expect([source(), isMarked(), plain.started]).toEqual([null, true, []])

		answer.resolve({ edit: BRIGHT })
		await flushPromises()
		expect(source()).toBe('blob:1')
	})
})

describe('the filmstrip with edited photos', () => {
	const PICTURES = Array.from({ length: 30 }, (_, at) => photo(at + 1))

	async function mountStrip(edits: ReadonlyMap<number, EditSettings>, options: Options = {}) {
		const { context, calls } = fakeEditContext({ stated: new Map([...edits].map(([id, settings]) => [id, writeOf(settings)])), ...options })
		const mounted = mountWithEdit(LoupeFilmstrip, {
			pictures: PICTURES,
			index: 0,
			decisionOf: () => UNDECIDED,
			seriesOf: new Map(),
			imageUrl: urlFor,
			pinned: null,
			observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
				onSize(5 * FILMSTRIP_THUMB, FILMSTRIP_THUMB)
				return () => undefined
			},
		}, { context })
		await flushPromises()
		return { ...mounted, context, calls }
	}

	// spec: EDIT-007.1, EDIT-007.3, EDIT-005.7
	it('shows the render with the small mark and names it, and leaves the others as they are', async () => {
		const { wrapper, calls } = await mountStrip(new Map([[2, { ...exposed(1), crop: { cx: 0, cy: 0, w: 400, h: 400, angle: 0 } }]]))
		const [first, second] = wrapper.findAll('.loupe-filmstrip__photo')

		expect([first!.attributes('aria-label'), first!.get('img').attributes('src'), first!.find('.edited-mark').exists()]).toEqual(['IMG_1', '/img/1/256/1000', false])
		expect([second!.attributes('aria-label'), second!.get('img').attributes('src'), second!.get('.edited-mark').classes()]).toEqual(['IMG_2, edited', 'blob:1', ['edited-mark', 'edited-mark--small', 'loupe-filmstrip__edited']])
		expect(second!.get('.edited-thumb').attributes('style')).toContain('aspect-ratio: 400 / 400')
		expect(calls.thumbs).toEqual([1])
	})

	// spec: EDIT-007.14
	it('renders those on screen before those just outside', async () => {
		const slots: (() => void)[] = []
		const { calls } = await mountStrip(new Map([[7, exposed(7)], [5, exposed(5)]]), { thumbs: { slot: (run) => void slots.push(run) } })

		for (let at = 0; at < 2; at += 1) {
			slots.splice(0).forEach((run) => run())
			await flushPromises()
		}

		expect(calls.thumbs).toEqual([5, 7])
	})
})
