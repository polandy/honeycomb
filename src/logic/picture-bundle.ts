// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from './long-press.ts'

/** How long a picture's writes wait for a further step before they start (ADR 0032). */
export const BUNDLE_IDLE_MS = 2000

/** The picture whose writes wait, the writes in order and the cancel of its idle timer. */
interface Waiting<P> {
	readonly picture: P
	readonly writes: (() => void)[]
	cancel: () => void
}

/** What a bundle reports and how long it holds a picture. */
export interface BundleOptions<P> {
	/** Hears the picture whose writes wait, or null once none does. */
	readonly onWaiting?: (picture: P | null) => void
	/** Hears the count of `held()` each time it may have changed. */
	readonly onHeld?: (pictures: number) => void
	readonly idleMs?: number
}

/** Holds the writes of one picture until the user leaves it or it stays idle; a write of several pictures, or of none, starts at once (ADR 0032). */
export function pictureBundle<P>(schedule: Schedule, { onWaiting = () => {}, onHeld = () => {}, idleMs = BUNDLE_IDLE_MS }: BundleOptions<P> = {}) {
	let waiting: Waiting<P> | null = null
	const inFlight = new Map<Promise<unknown>, readonly P[]>()

	/** How many pictures have writes waiting or being sent. */
	function held(): number {
		return new Set([...(waiting === null ? [] : [waiting.picture]), ...[...inFlight.values()].flat()]).size
	}

	/** Starts the write of the pictures and keeps it in flight until it settles. */
	function start<T>(pictures: readonly P[], write: () => Promise<T>): Promise<T> {
		const running = write()
		inFlight.set(running, pictures)
		onHeld(held())
		const settled = () => {
			inFlight.delete(running)
			onHeld(held())
		}
		running.then(settled, settled)
		return running
	}

	/** Starts the waiting writes together, in order. */
	function release() {
		if (waiting === null) {
			return
		}
		const { writes, cancel } = waiting
		waiting = null
		cancel()
		onWaiting(null)
		writes.forEach((write) => write())
	}

	/** Starts the write at once, after the waiting writes, for a write no user step is still adding to. */
	function addNow<T>(pictures: readonly P[], write: () => Promise<T>): Promise<T> {
		release()
		return start(pictures, write)
	}

	/** Queues the write of the pictures; it answers once it ran. */
	function add<T>(pictures: readonly P[], write: () => Promise<T>): Promise<T> {
		const [only] = pictures
		if (pictures.length !== 1 || only === undefined) {
			release()
			return start(pictures, write)
		}
		if (waiting !== null && waiting.picture !== only) {
			release()
		}
		return new Promise<T>((resolve, reject) => {
			const run = () => void start(pictures, write).then(resolve, reject)
			if (waiting === null) {
				waiting = { picture: only, writes: [run], cancel: () => {} }
				onWaiting(only)
			} else {
				waiting.cancel()
				waiting.writes.push(run)
			}
			waiting.cancel = schedule(release, idleMs)
			onHeld(held())
		})
	}

	/** Starts the waiting writes unless their picture is still the one shown. */
	function leave(shown: P | null) {
		if (waiting !== null && waiting.picture !== shown) {
			release()
		}
	}

	/** Starts the waiting writes when `ready` says their picture may be written now; otherwise they stay held (XMP-008.21). */
	function releaseIf(ready: (picture: P) => boolean) {
		if (waiting !== null && ready(waiting.picture)) {
			release()
		}
	}

	/** Starts the waiting writes and resolves once every write started, and every write those lead to, has settled. */
	async function flush() {
		release()
		while (inFlight.size > 0) {
			await Promise.allSettled([...inFlight.keys()])
			release()
		}
	}

	return { add, addNow, leave, releaseIf, flush, held }
}
