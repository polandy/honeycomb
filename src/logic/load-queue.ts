// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A load waiting in or running through a `LoadQueue`. */
export interface QueuedLoad {
	/** Moves a waiting load to a new priority, lowest first; a started one keeps going. */
	prioritise(priority: number): void
	/** Drops a waiting load; a running one keeps its slot until it settles, unreported. */
	cancel(): void
}

/** Runs image loads a few at a time, ahead of the background work that shares their slots (GRID-001.15, .31). */
export interface LoadQueue {
	/** Queues the load of `url`; `settled` hears whether it loaded, before the next load starts. */
	enqueue(url: string, priority: number, settled: (loaded: boolean) => void): QueuedLoad
	/** Runs `task` in a slot once no load waits, behind every load and the earlier tasks; resolves or rejects with it. */
	background<T>(task: () => Promise<T>, options?: BackgroundOptions): Promise<T>
}

/** Whether a background task holds its slot long, so it counts against the `long` share. */
export interface BackgroundOptions {
	readonly long?: boolean
}

/** How many of the slots the background work and its long tasks may hold, and where a failing `settled` callback is reported. */
export interface LoadQueueOptions {
	readonly background?: number
	readonly long?: number
	readonly onError?: (error: unknown) => void
}

interface Entry {
	readonly order: number
	readonly start: () => Promise<boolean>
	readonly settled: (loaded: boolean) => void
	readonly background: boolean
	readonly long: boolean
	priority: number
	cancelled: boolean
}

/** Without a listener, a failing callback surfaces as an unhandled rejection. */
function rethrown(error: unknown): never {
	throw error
}

/** A queue with at most `limit` loads and tasks in flight, at most `background` of them tasks and `long` of those long, that starts the lowest priority, then the oldest. */
export function createLoadQueue(load: (url: string) => Promise<void>, limit: number, { background = limit, long = background, onError = rethrown }: LoadQueueOptions = {}): LoadQueue {
	const waiting: Entry[] = []
	let running = 0
	let runningBackground = 0
	let runningLong = 0
	let requested = 0

	const before = (a: Entry, b: Entry) => a.priority < b.priority || (a.priority === b.priority && a.order < b.order)

	/** Starts waiting loads while slots are free, background and long tasks only within their share. */
	function startNext(): void {
		while (running < limit) {
			const startable = waiting.filter((entry) => !entry.background || (runningBackground < background && (!entry.long || runningLong < long)))
			if (startable.length === 0) {
				return
			}
			const first = startable.reduce((best, entry) => (before(entry, best) ? entry : best))
			waiting.splice(waiting.indexOf(first), 1)
			run(first).catch(onError)
		}
	}

	/** Runs one entry in a slot, reports it unless cancelled, then frees the slot. */
	async function run(entry: Entry): Promise<void> {
		running++
		runningBackground += entry.background ? 1 : 0
		runningLong += entry.long ? 1 : 0
		const loaded = await entry.start()
		running--
		runningBackground -= entry.background ? 1 : 0
		runningLong -= entry.long ? 1 : 0
		try {
			if (!entry.cancelled) {
				entry.settled(loaded)
			}
		} finally {
			startNext()
		}
	}

	/** Queues an entry and starts what the slots allow. */
	function add(start: Entry['start'], priority: number, settled: Entry['settled'], isBackground: boolean, isLong = false): Entry {
		const entry: Entry = { order: requested++, start, settled, background: isBackground, long: isLong, priority, cancelled: false }
		waiting.push(entry)
		startNext()
		return entry
	}

	return {
		enqueue(url, priority, settled) {
			const entry = add(() => load(url).then(() => true, () => false), priority, settled, false)
			return {
				prioritise(next) {
					entry.priority = next
				},
				cancel() {
					entry.cancelled = true
					const index = waiting.indexOf(entry)
					if (index >= 0) {
						waiting.splice(index, 1)
					}
				},
			}
		},
		background(task, { long: isLong = false } = {}) {
			return new Promise((resolve, reject) => {
				add(() => task().then((value) => {
					resolve(value)
					return true
				}, (error: unknown) => {
					reject(error)
					return false
				}), Number.POSITIVE_INFINITY, () => undefined, true, isLong)
			})
		},
	}
}
