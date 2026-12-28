// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeClock, LookalikeState } from '../../src/loupe/loupe-lookalikes.ts'

import { describe, expect, it } from 'vitest'
import { createLookalikeLookup, createLookalikePlaces, LOOKALIKE_BUSY_MS, LOOKALIKE_DWELL_MS, LOOKALIKE_OPEN_MAX } from '../../src/loupe/loupe-lookalikes.ts'

/** A clock that runs a timer only when the test advances it. */
function fakeClock() {
	let now = 0
	let next = 0
	const timers = new Map<number, { at: number, run: () => void }>()
	const clock: LookalikeClock = {
		after(ms, run) {
			const id = next++
			timers.set(id, { at: now + ms, run })
			return () => timers.delete(id)
		},
	}
	return {
		clock,
		advance(ms: number) {
			now += ms
			for (const [id, timer] of [...timers]) {
				if (timer.at <= now) {
					timers.delete(id)
					timer.run()
				}
			}
		},
		pending: () => timers.size,
	}
}

/** The server's refusal while another look-up runs. */
class Busy extends Error {}

interface Call { fileId: number, resolve: (value: string) => void, reject: (error: Error) => void }

function setup(related?: (answer: string) => readonly number[], places = createLookalikePlaces()) {
	const time = fakeClock()
	const calls: Call[] = []
	const lookup = createLookalikeLookup<string>({
		clock: time.clock,
		places,
		related,
		isBusy: (error) => error instanceof Busy,
		fetch: (fileId) => new Promise<string>((resolve, reject) => {
			calls.push({ fileId, resolve, reject })
		}),
	})
	const states: LookalikeState<string>[] = []
	lookup.subscribe((state) => states.push(state))
	return { ...time, calls, lookup, states }
}

/** Lets the handlers of a settled request run, the last one three promises on. */
async function flush() {
	for (let step = 0; step < 4; step++) {
		await Promise.resolve()
	}
}

describe('createLookalikeLookup', () => {
	it('waits the dwell of 400 ms before it asks the server', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(LOOKALIKE_DWELL_MS).toBe(400)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(399)
		expect(t.calls).toHaveLength(0)
		t.advance(1)
		expect(t.calls).toHaveLength(1)
		expect(t.lookup.state()).toEqual({ phase: 'checking' })
	})

	// spec: LOUPE-005.1
	it('fires no request while photos are paged faster than the dwell', () => {
		const t = setup()
		for (let id = 1; id <= 5; id++) {
			t.lookup.show({ fileId: id, etag: 'e' })
			t.advance(399)
		}
		expect(t.calls).toHaveLength(0)
		expect(t.pending()).toBe(1)
	})

	// spec: LOUPE-005.2
	it('drops the late answer of a photo the user paged away from', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.calls[0]!.resolve('stale')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		t.calls[1]!.resolve('fresh')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'fresh' })
	})

	it('shows no failure of a request for an older version of the photo', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 1, etag: 'a2' })
		t.calls[0]!.reject(new Error('boom'))
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	// spec: LOUPE-005.3
	it('answers a seen photo from the cache at once, with no wait and no request', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'one' })
		expect(t.pending()).toBe(0)
		t.advance(1000)
		expect(t.calls).toHaveLength(1)
	})

	it('asks again for a photo whose etag changed', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.show({ fileId: 1, etag: 'b' })
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	// spec: LOUPE-005.4
	it('shows a failure, keeps it out of the cache and asks again at once on retry', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.reject(new Error('boom'))
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'failed' })
		t.lookup.retry()
		expect(t.lookup.state()).toEqual({ phase: 'checking' })
		expect(t.calls).toHaveLength(2)
		expect(t.calls[1]!.fileId).toBe(1)
		t.calls[1]!.resolve('ok')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'ok' })
	})

	it('ignores a retry when nothing failed', () => {
		const t = setup()
		t.lookup.retry()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.lookup.retry()
		expect(t.calls).toHaveLength(0)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	// spec: LOUPE-005.5
	it('clears the entry of a photo that was trashed, moved or flagged and looks it up again', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.invalidate([1])
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		expect(t.calls).toHaveLength(2)
	})

	it('clears every entry whose group names the changed photo', async () => {
		const t = setup((answer) => (answer === 'one' ? [1, 7] : []))
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.advance(400)
		t.calls[1]!.resolve('two')
		await flush()
		t.lookup.invalidate([7])
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.lookup.show({ fileId: 2, etag: 'b' })
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'two' })
	})

	// spec: LOUPE-005.26
	it('forgets every entry on refresh and looks the shown photo up again', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.advance(400)
		t.calls[1]!.resolve('two')
		await flush()

		t.lookup.refresh()

		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		expect(t.calls).toHaveLength(3)
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	it('refreshes nothing once the loupe is closed', () => {
		const t = setup()
		t.lookup.refresh()
		expect(t.lookup.state()).toEqual({ phase: 'idle' })
	})

	// spec: LOUPE-005.5
	it('looks the shown photo up again when only a photo its answer names changed', async () => {
		const t = setup((answer) => (answer === 'one' ? [7] : []))
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.calls[0]!.resolve('one')
		await flush()
		t.lookup.invalidate([7])
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		expect(t.calls).toHaveLength(2)
	})

	// spec: LOUPE-005.5
	it('drops the answer under way for an invalidated photo and asks again', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.invalidate([1])
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.calls[0]!.resolve('before the change')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		t.calls[1]!.resolve('after the change')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'after the change' })
	})

	// spec: LOUPE-005.5
	it('does not take up an open request again when a photo changed while another one was shown', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.lookup.invalidate([7])
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	// spec: LOUPE-005.28
	it('sends no request beyond the bound while 30 photos are paged and none is answered, and the last photo gets its answer', async () => {
		const t = setup()
		for (let id = 1; id <= 30; id++) {
			t.lookup.show({ fileId: id, etag: 'e' })
			t.advance(LOOKALIKE_DWELL_MS)
		}
		expect(LOOKALIKE_OPEN_MAX).toBe(2)
		expect(t.calls.map(({ fileId }) => fileId)).toEqual([1, 2])
		expect(t.lookup.state()).toEqual({ phase: 'checking' })

		t.calls[0]!.reject(new Busy())
		await flush()
		expect(t.calls.map(({ fileId }) => fileId)).toEqual([1, 2, 30])
		t.calls[1]!.resolve('two')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'checking' })
		t.calls[2]!.resolve('thirty')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'thirty' })
		expect(t.calls).toHaveLength(3)
	})

	// spec: LOUPE-005.28
	it('sends nothing for a photo paged past before a request ended', async () => {
		const t = setup()
		for (const id of [1, 2, 3]) {
			t.lookup.show({ fileId: id, etag: 'e' })
			t.advance(LOOKALIKE_DWELL_MS)
		}
		t.lookup.show({ fileId: 4, etag: 'e' })
		t.calls[0]!.resolve('one')
		await flush()
		expect(t.calls).toHaveLength(2)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.lookup.hide()
		t.calls[1]!.resolve('two')
		await flush()
		expect(t.calls).toHaveLength(2)
		expect(t.lookup.state()).toEqual({ phase: 'idle' })
	})

	// spec: LOUPE-005.28
	it('counts the requests of a closed loupe, so one opened again sends its own only when one of them ends', async () => {
		const places = createLookalikePlaces()
		const closed = setup(undefined, places)
		for (const id of [1, 2]) {
			closed.lookup.show({ fileId: id, etag: 'e' })
			closed.advance(LOOKALIKE_DWELL_MS)
		}
		closed.lookup.hide()
		const opened = setup(undefined, places)
		opened.lookup.show({ fileId: 2, etag: 'e' })
		opened.advance(LOOKALIKE_DWELL_MS)
		expect(opened.calls).toHaveLength(0)
		expect(opened.lookup.state()).toEqual({ phase: 'checking' })

		closed.calls[0]!.reject(new Error('boom'))
		await flush()
		expect(opened.calls.map(({ fileId }) => fileId)).toEqual([2])
		opened.calls[0]!.resolve('two')
		await flush()
		expect(opened.lookup.state()).toEqual({ phase: 'ready', answer: 'two' })
		expect(closed.lookup.state()).toEqual({ phase: 'idle' })
	})

	// spec: LOUPE-005.28
	it('waits for the request already open for a photo the user pages back to', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(LOOKALIKE_DWELL_MS)
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.lookup.show({ fileId: 1, etag: 'a' })
		expect(t.lookup.state()).toEqual({ phase: 'checking' })
		expect(t.pending()).toBe(0)
		t.calls[0]!.resolve('one')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'one' })
		expect(t.calls).toHaveLength(1)
	})

	// spec: LOUPE-005.29
	it('keeps checking when the server turns the look-up away and asks again for the photo still shown', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(LOOKALIKE_DWELL_MS)
		for (const round of [1, 2]) {
			t.calls[round - 1]!.reject(new Busy())
			await flush()
			t.advance(LOOKALIKE_BUSY_MS - 1)
			expect(t.calls).toHaveLength(round)
			t.advance(1)
			expect(t.calls).toHaveLength(round + 1)
		}
		t.calls[2]!.resolve('one')
		await flush()
		expect(t.states.map(({ phase }) => phase)).toEqual(['waiting', 'checking', 'ready'])
	})

	// spec: LOUPE-005.29
	it('does not ask again for a photo the server turned away once another one is shown or the loupe closed', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(LOOKALIKE_DWELL_MS)
		t.calls[0]!.reject(new Busy())
		await flush()
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.advance(LOOKALIKE_BUSY_MS)
		expect(t.calls.map(({ fileId }) => fileId)).toEqual([1, 2])
		t.calls[1]!.reject(new Busy())
		await flush()
		t.lookup.hide()
		t.advance(LOOKALIKE_BUSY_MS)
		expect(t.calls).toHaveLength(2)
	})

	it('leaves the state alone when an unrelated photo is invalidated', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.lookup.invalidate([9])
		expect(t.pending()).toBe(1)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	it('goes idle, stops its timer and drops the open answer on hide', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.lookup.hide()
		expect(t.lookup.state()).toEqual({ phase: 'idle' })
		expect(t.pending()).toBe(0)
		t.calls[0]!.resolve('late')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'idle' })
	})

	it('tells a subscriber each change and stops after unsubscribe', () => {
		const t = setup()
		const own: string[] = []
		const stop = t.lookup.subscribe((state) => own.push(state.phase))
		t.lookup.show({ fileId: 1, etag: 'a' })
		stop()
		t.lookup.hide()
		expect(own).toEqual(['waiting'])
		expect(t.states.map((s) => s.phase)).toEqual(['waiting', 'idle'])
	})
})
