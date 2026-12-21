// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeClock, LookalikeState } from '../../src/loupe/loupe-lookalikes.ts'

import { describe, expect, it } from 'vitest'
import { createLookalikeLookup, LOOKALIKE_DWELL_MS } from '../../src/loupe/loupe-lookalikes.ts'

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

interface Call { fileId: number, signal: AbortSignal, resolve: (value: string) => void, reject: (error: Error) => void }

function setup(related?: (answer: string) => readonly number[]) {
	const time = fakeClock()
	const calls: Call[] = []
	const lookup = createLookalikeLookup<string>({
		clock: time.clock,
		related,
		fetch: (fileId, signal) => new Promise<string>((resolve, reject) => {
			calls.push({ fileId, signal, resolve, reject })
		}),
	})
	const states: LookalikeState<string>[] = []
	lookup.subscribe((state) => states.push(state))
	return { ...time, calls, lookup, states }
}

async function flush() {
	await Promise.resolve()
	await Promise.resolve()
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
	it('aborts the request of a photo the user paged away from and drops its late answer', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 2, etag: 'b' })
		expect(t.calls[0]!.signal.aborted).toBe(true)
		t.calls[0]!.resolve('stale')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
		t.advance(400)
		t.calls[1]!.resolve('fresh')
		await flush()
		expect(t.lookup.state()).toEqual({ phase: 'ready', answer: 'fresh' })
	})

	it('drops an answer that arrives after an abort even when the request ignored the signal', async () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 1, etag: 'a2' })
		t.calls[0]!.reject(new Error('aborted'))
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

	it('aborts a request under way for an invalidated photo and asks again', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.invalidate([1])
		expect(t.calls[0]!.signal.aborted).toBe(true)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	it('leaves the state alone when an unrelated photo is invalidated', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.lookup.invalidate([9])
		expect(t.pending()).toBe(1)
		expect(t.lookup.state()).toEqual({ phase: 'waiting' })
	})

	it('goes idle and stops its timer on hide', () => {
		const t = setup()
		t.lookup.show({ fileId: 1, etag: 'a' })
		t.advance(400)
		t.lookup.show({ fileId: 2, etag: 'b' })
		t.lookup.hide()
		expect(t.lookup.state()).toEqual({ phase: 'idle' })
		expect(t.pending()).toBe(0)
		expect(t.calls[0]!.signal.aborted).toBe(true)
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
