// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How long a photo stays shown before its look-up starts, so paging fast asks nothing (LOUPE-005.1). */
export const LOOKALIKE_DWELL_MS = 400

/** The photo a look-up is for; the etag tells a changed file from the one cached. */
export interface LookalikeKey { readonly fileId: number, readonly etag: string }

/** The phases of a look-up. */
export const LOOKALIKE_PHASE = {
	IDLE: 'idle',
	WAITING: 'waiting',
	CHECKING: 'checking',
	READY: 'ready',
	FAILED: 'failed',
} as const

/** The look-up of the photo shown: nothing, waiting out the dwell, asking, answered or failed. */
export type LookalikeState<T>
	= | { readonly phase: 'idle' }
		| { readonly phase: 'waiting' }
		| { readonly phase: 'checking' }
		| { readonly phase: 'ready', readonly answer: T }
		| { readonly phase: 'failed' }

/** The injected time: runs `run` after `ms` and returns the function that cancels it. */
export interface LookalikeClock { after: (ms: number, run: () => void) => () => void }

/** What the look-up needs from outside. */
export interface LookalikeDeps<T> {
	readonly clock: LookalikeClock
	/** Asks the server; rejects on failure and should stop when `signal` aborts. */
	readonly fetch: (fileId: number, signal: AbortSignal) => Promise<T>
	/** The file ids an answer's group names, so a change to one clears the entries that show it. */
	readonly related?: ((answer: T) => readonly number[]) | undefined
}

/** Looks up the copies and similar photos of the shown photo after a dwell (LOUPE-005). */
export function createLookalikeLookup<T>(deps: LookalikeDeps<T>) {
	const cache = new Map<number, { readonly etag: string, readonly answer: T }>()
	const listeners = new Set<(state: LookalikeState<T>) => void>()
	let current: LookalikeKey | null = null
	let state: LookalikeState<T> = { phase: LOOKALIKE_PHASE.IDLE }
	let cancelTimer: (() => void) | null = null
	let abort: AbortController | null = null

	/** Stores the state and tells every listener. */
	function set(next: LookalikeState<T>): void {
		state = next
		for (const listener of listeners) {
			listener(next)
		}
	}

	/** Cancels the dwell timer and aborts the request under way. */
	function stop(): void {
		cancelTimer?.()
		cancelTimer = null
		abort?.abort()
		abort = null
	}

	/** Sends the request for `key` and keeps its answer unless it was aborted meanwhile. */
	function ask(key: LookalikeKey): void {
		const own = new AbortController()
		abort = own
		set({ phase: LOOKALIKE_PHASE.CHECKING })
		deps.fetch(key.fileId, own.signal).then((answer) => {
			if (own.signal.aborted) {
				return
			}
			abort = null
			cache.set(key.fileId, { etag: key.etag, answer })
			set({ phase: LOOKALIKE_PHASE.READY, answer })
		}, () => {
			if (own.signal.aborted) {
				return
			}
			abort = null
			set({ phase: LOOKALIKE_PHASE.FAILED })
		})
	}

	/** Starts the look-up of `key`: from the cache, or after the dwell. */
	function begin(key: LookalikeKey): void {
		stop()
		current = key
		const hit = cache.get(key.fileId)
		if (hit !== undefined && hit.etag === key.etag) {
			set({ phase: LOOKALIKE_PHASE.READY, answer: hit.answer })
			return
		}
		set({ phase: LOOKALIKE_PHASE.WAITING })
		cancelTimer = deps.clock.after(LOOKALIKE_DWELL_MS, () => {
			cancelTimer = null
			ask(key)
		})
	}

	return {
		/** The state now. */
		state: (): LookalikeState<T> => state,
		/** Calls `listener` with each new state; returns the function that stops it. */
		subscribe(listener: (state: LookalikeState<T>) => void): () => void {
			listeners.add(listener)
			return () => listeners.delete(listener)
		},
		/** The loupe shows this photo: answers from the cache, or asks after the dwell. */
		show: begin,
		/** The loupe closed: stops the wait and the request. */
		hide(): void {
			stop()
			current = null
			set({ phase: LOOKALIKE_PHASE.IDLE })
		},
		/** Tries again at once after a failure; nothing else retries. */
		retry(): void {
			if (state.phase === LOOKALIKE_PHASE.FAILED && current !== null) {
				stop()
				ask(current)
			}
		},
		/** The hashes changed: forgets every entry and looks the shown photo up again. */
		refresh(): void {
			cache.clear()
			if (current !== null && state.phase !== LOOKALIKE_PHASE.IDLE) {
				begin(current)
			}
		},
		/** Photos were trashed, moved or flagged: forgets every entry they touch and looks the shown one up again. */
		invalidate(fileIds: readonly number[]): void {
			const changed = new Set(fileIds)
			for (const [id, entry] of cache) {
				if (changed.has(id) || (deps.related?.(entry.answer) ?? []).some((related) => changed.has(related))) {
					cache.delete(id)
				}
			}
			if (current !== null && state.phase !== LOOKALIKE_PHASE.IDLE && (changed.has(current.fileId) || (state.phase === LOOKALIKE_PHASE.READY && !cache.has(current.fileId)))) {
				begin(current)
			}
		},
	}
}
