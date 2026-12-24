// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ThumbOutcome } from '../../../src/edit/thumb-service.ts'
import type { FakeThumbs } from './edit-fakes.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, fakeThumbs, photo, sourceNamed, writeOf } from './edit-fakes.ts'

const QUARTER = { cx: 0, cy: 0, w: 300, h: 200, angle: 0 }
const SQUARE = { cx: 0, cy: 0, w: 400, h: 400, angle: 0 }

function serviceOf(seams: FakeThumbs = {}) {
	const calls = { fetched: [] as string[], thumbs: [] as (number | undefined)[], urls: [] as string[], revoked: [] as string[] }
	const loaded: [string, number][] = []
	const closed: string[] = []
	const service = fakeThumbs(calls, {
		orientationOf: () => seams.orientationOf?.() ?? 1,
		load: async (_picture, url, orientation) => {
			loaded.push([url, orientation])
			return sourceNamed(url, closed)
		},
	}, seams)
	const jobOf = (id: number, exposure = 1, crop: typeof SQUARE | null = null) => service.jobOf(photo(id), writeOf({ ...exposed(exposure), crop }), 256)!
	/** Asks for the thumbnail and records how it ended. */
	const ask = (id: number, visible = true, exposure = 1) => {
		const ended: ThumbOutcome[] = []
		const job = jobOf(id, exposure)
		return { job, ended, request: service.request(job, visible, (outcome) => ended.push(outcome)) }
	}
	return { service, calls, loaded, closed, jobOf, ask }
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})

describe('the thumbnail of an edit', () => {
	// spec: EDIT-007.8, EDIT-007.12
	it('is drawn from the plain tile\'s preview, or the next larger one for a tight crop, in the shape of the crop', () => {
		const { jobOf } = serviceOf()

		expect(jobOf(1)).toMatchObject({ sourceUrl: '/1/256', plainUrl: '/1/256', shape: { width: 600, height: 400 } })
		expect(jobOf(1, 1, QUARTER)).toMatchObject({ sourceUrl: '/1/1024', plainUrl: '/1/256', shape: { width: 300, height: 200 } })
		expect(jobOf(1, 1, SQUARE)).toMatchObject({ sourceUrl: '/1/256', shape: { width: 400, height: 400 } })
	})

	// spec: EDIT-007.8
	it('has a new key and a turned crop once the photo is turned', () => {
		let orientation = 1
		const { jobOf } = serviceOf({ orientationOf: () => orientation })
		const upright = jobOf(1, 1, QUARTER)

		orientation = 6
		const turned = jobOf(1, 1, QUARTER)

		expect(turned.key).not.toBe(upright.key)
		expect(turned).toMatchObject({ edit: { orientation: 6, settings: { crop: { w: 200, h: 300 } } }, shape: { width: 200, height: 300 } })
	})

	it('does not exist for a reset edit or a photo that no folder lists', () => {
		const { service } = serviceOf()
		const { etag: _etag, ...asset } = photo(1).rendered!
		const unlisted = { ...photo(1), rendered: asset }

		expect(service.jobOf(photo(1), writeOf(null), 256)).toBeNull()
		expect(service.jobOf(unlisted, writeOf(exposed(1)), 256)).toBeNull()
	})
})

describe('a request', () => {
	// spec: EDIT-007.1
	it('loads the preview through the page\'s loads, draws it, frees its pixels and gives the picture\'s URL', async () => {
		const { calls, loaded, closed, ask, service } = serviceOf()

		const { ended, job } = ask(1)
		await flushPromises()

		expect(calls.fetched).toEqual(['/1/256'])
		expect(loaded).toEqual([['/1/256', 1]])
		expect(closed).toEqual(['/1/256'])
		expect(ended).toEqual([{ url: 'blob:1' }])
		expect(service.hold(job.key)).toBe('blob:1')
	})

	// spec: EDIT-007.14
	it('is served before those off screen, also when it only became visible', async () => {
		const slots: (() => void)[] = []
		const { calls, ask } = serviceOf({ slot: (run) => slots.push(run) })
		ask(1, false, 1)
		ask(2, false, 2)
		const third = ask(3, false, 3)
		ask(4, true, 4)
		await flushPromises()
		third.request.prioritise(true)
		ask(1, false, 1)

		for (let at = 0; at < 4; at += 1) {
			slots.splice(0).forEach((run) => run())
			await flushPromises()
		}

		expect(calls.thumbs).toEqual([3, 4, 1, 2])
	})

	// spec: EDIT-007.14
	it('moves its preview\'s load too, before those off screen', async () => {
		const gates = Array.from({ length: 6 }, () => deferred<void>())
		const running = [...gates]
		const { calls, ask } = serviceOf({ fetch: async () => running.shift()?.promise })
		gates.forEach((_, at) => ask(at + 1))
		ask(7, false)
		ask(8, false).request.prioritise(true)

		gates[0]!.resolve()
		await flushPromises()

		expect(calls.fetched.slice(6)).toEqual(['/8/256', '/7/256'])
	})

	// spec: EDIT-007.14
	it('is dropped before its load and before its render once nobody waits, and stays while another does', async () => {
		const slots: (() => void)[] = []
		const { calls, ask } = serviceOf({ slot: (run) => slots.push(run) })
		const gone = ask(1, true, 1)
		const shared = ask(2, true, 2)
		const other = ask(2, true, 2)
		await flushPromises()

		gone.request.cancel()
		shared.request.cancel()
		slots.splice(0).forEach((run) => run())
		await flushPromises()

		expect(calls.thumbs).toEqual([2])
		expect([gone.ended, shared.ended, other.ended]).toEqual([[], [], [{ url: 'blob:1' }]])
		other.request.cancel()
		gone.request.prioritise(true)
		expect(slots).toEqual([])
	})

	it('drops a load that waits and starts anew when it is asked for again', async () => {
		const gate = deferred<void>()
		const { calls, ask } = serviceOf({ fetch: async () => gate.promise })
		const first = ask(1)
		first.request.cancel()
		const again = ask(1)
		gate.resolve()
		await flushPromises()

		expect([first.ended, again.ended]).toEqual([[], [{ url: 'blob:1' }]])
		expect(calls.thumbs).toEqual([1])
	})

	it('says apart that the preview did not load and that the browser could not draw it', async () => {
		const { ask, calls } = serviceOf({
			fetch: async (url) => {
				if (url.startsWith('/1/')) {
					throw new Error('offline')
				}
			},
			render: async () => {
				throw new Error('no WebGL2')
			},
		})
		const [unloaded, undrawn] = [ask(1), ask(2)]
		await flushPromises()

		expect([unloaded.ended, undrawn.ended]).toEqual([[{ failed: 'load' }], [{ failed: 'draw' }]])
		expect(calls.urls).toEqual([])
	})
})

describe('the finished thumbnails', () => {
	// spec: EDIT-007.13
	it('are revoked when they leave the cache, one that still shows only once it is let go', async () => {
		const { calls, ask, service } = serviceOf({ maxBytes: 250 })
		const [first, second] = [ask(1), ask(2)]
		await flushPromises()
		service.release(second.job.key)
		service.hold(second.job.key)
		ask(3)
		await flushPromises()

		expect(calls.revoked).toEqual([])
		expect(service.hold(first.job.key)).toBe('blob:1')
		service.release(first.job.key)
		expect(calls.revoked).toEqual([])
		service.release(first.job.key)
		expect(calls.revoked).toEqual(['blob:1'])
		expect(service.hold(first.job.key)).toBeNull()
	})

	// spec: EDIT-007.13
	it('are revoked at once when nobody shows them', async () => {
		const { calls, ask, service } = serviceOf({ maxBytes: 100 })
		const first = ask(1)
		await flushPromises()
		service.release(first.job.key)
		expect(calls.revoked).toEqual([])
		ask(2)
		await flushPromises()

		expect(calls.revoked).toEqual(['blob:1'])
	})

	// spec: EDIT-007.13
	it('show but are not kept when one is larger than the cache', async () => {
		const { calls, ask, service } = serviceOf({ maxBytes: 99 })
		const { ended, job } = ask(1)
		await flushPromises()

		expect([ended, calls.revoked]).toEqual([[{ url: 'blob:1' }], []])
		service.release(job.key)
		service.release(job.key)

		expect(calls.revoked).toEqual(['blob:1'])
		expect(service.hold(job.key)).toBeNull()
	})

	it('keep the render that ran on after everyone left', async () => {
		const drawn = deferred<Blob>()
		const { ask, service, calls } = serviceOf({ render: () => drawn.promise })
		const { request, job, ended } = ask(1)
		await flushPromises()
		request.cancel()
		drawn.resolve(new Blob(['x']))
		await flushPromises()

		expect([ended, calls.revoked]).toEqual([[], []])
		expect(service.hold(job.key)).toBe('blob:1')
	})
})
