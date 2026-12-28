// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How long a photo stays shown before its look-up starts, so paging fast asks nothing (LOUPE-005.1). */
export const LOOKALIKE_DWELL_MS = 400
/** The most requests open at once: one the server computes and a newer one that ends it (LOUPE-005.28). */
export const LOOKALIKE_OPEN_MAX = 2
/** How long the page waits before it asks again for a photo the server turned away (LOUPE-005.29). */
export const LOOKALIKE_BUSY_MS = 1000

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

/** The places of the open requests: `LOOKALIKE_OPEN_MAX` for all look-ups that share them. */
export interface LookalikePlaces {
	/** Runs `run` in a place, now or once one is free; returns the function that gives up waiting. */
	take: (run: () => void) => () => void
	/** Gives a place back, to the one waiting longest. */
	free: () => void
}

/** Creates the places, shared by every loupe of a page, as a closed loupe's requests run on (LOUPE-005.28). */
export function createLookalikePlaces(): LookalikePlaces {
	const waiting = new Set<() => void>()
	let taken = 0
	return {
		take(run) {
			if (taken < LOOKALIKE_OPEN_MAX) {
				taken++
				run()
				return () => undefined
			}
			waiting.add(run)
			return () => waiting.delete(run)
		},
		free() {
			const [next] = waiting
			if (next === undefined) {
				taken--
			} else {
				waiting.delete(next)
				next()
			}
		},
	}
}

/** What the look-up needs from outside. */
export interface LookalikeDeps<T> {
	readonly clock: LookalikeClock
	readonly places: LookalikePlaces
	/** Asks the server; rejects on failure. Never aborted: the server computes on after an abort, and only the answer tells that it ended. */
	readonly fetch: (fileId: number) => Promise<T>
	/** Whether a rejection means that the server turned the look-up away for now. */
	readonly isBusy: (error: unknown) => boolean
	/** The file ids an answer's group names, so a change to one clears the entries that show it. */
	readonly related?: ((answer: T) => readonly number[]) | undefined
}

/** A request the server has not answered yet; a dropped one answers for a photo that changed meanwhile. */
interface OpenRequest { readonly key: LookalikeKey, dropped: boolean }

/** Whether two keys name the same version of the same photo. */
const isSame = (a: LookalikeKey | null, b: LookalikeKey) => a !== null && a.fileId === b.fileId && a.etag === b.etag

/** Looks up the copies and similar photos of the shown photo after a dwell (LOUPE-005). */
export function createLookalikeLookup<T>(deps: LookalikeDeps<T>) {
	const cache = new Map<number, { readonly etag: string, readonly answer: T }>()
	const listeners = new Set<(state: LookalikeState<T>) => void>()
	const open = new Set<OpenRequest>()
	let current: LookalikeKey | null = null
	let state: LookalikeState<T> = { phase: LOOKALIKE_PHASE.IDLE }
	/** Cancels the timer or the wait for a place of the photo shown. */
	let cancelPlan: (() => void) | null = null

	/** Stores the state and tells every listener. */
	function set(next: LookalikeState<T>): void {
		state = next
		for (const listener of listeners) {
			listener(next)
		}
	}

	/** Forgets what was planned for the photo shown so far; its request runs on. */
	function stop(): void {
		cancelPlan?.()
		cancelPlan = null
	}

	/** Asks for `key` after `ms`. */
	function askAfter(ms: number, key: LookalikeKey): void {
		cancelPlan = deps.clock.after(ms, () => ask(key))
	}

	/** Whether an open request will still answer for `key`. */
	const isAsked = (key: LookalikeKey) => [...open].some((request) => !request.dropped && isSame(request.key, key))

	/** Asks for the shown photo `key`, once a place is free. */
	function ask(key: LookalikeKey): void {
		cancelPlan = deps.places.take(() => send(key))
		if (state.phase !== LOOKALIKE_PHASE.CHECKING) {
			set({ phase: LOOKALIKE_PHASE.CHECKING })
		}
	}

	/** Sends the request for `key` and keeps its answer when its photo is still the one shown. */
	function send(key: LookalikeKey): void {
		const request: OpenRequest = { key, dropped: false }
		open.add(request)
		const isWanted = () => !request.dropped && isSame(current, key)
		deps.fetch(key.fileId).then((answer) => {
			open.delete(request)
			if (isWanted()) {
				cache.set(key.fileId, { etag: key.etag, answer })
				set({ phase: LOOKALIKE_PHASE.READY, answer })
			}
		}, (error: unknown) => {
			open.delete(request)
			if (!isWanted()) {
				return
			}
			if (deps.isBusy(error)) {
				askAfter(LOOKALIKE_BUSY_MS, key)
			} else {
				set({ phase: LOOKALIKE_PHASE.FAILED })
			}
		}).finally(deps.places.free)
	}

	/** Starts the look-up of `key`: from the cache, with the request already open for it, or after the dwell. */
	function begin(key: LookalikeKey): void {
		stop()
		current = key
		const hit = cache.get(key.fileId)
		if (hit !== undefined && hit.etag === key.etag) {
			set({ phase: LOOKALIKE_PHASE.READY, answer: hit.answer })
		} else if (isAsked(key)) {
			set({ phase: LOOKALIKE_PHASE.CHECKING })
		} else {
			set({ phase: LOOKALIKE_PHASE.WAITING })
			askAfter(LOOKALIKE_DWELL_MS, key)
		}
	}

	/** Drops the open requests, those of a photo paged away from and those `isStale` names, so none answers with what was true before a change. */
	function drop(isStale: (key: LookalikeKey) => boolean): void {
		for (const request of open) {
			request.dropped ||= !isSame(current, request.key) || isStale(request.key)
		}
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
		/** The loupe closed: stops the wait; an open request runs to its end unheard. */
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
			drop(() => true)
			if (current !== null && state.phase !== LOOKALIKE_PHASE.IDLE) {
				begin(current)
			}
		},
		/** Photos were trashed, moved or flagged: forgets every entry they touch and looks the shown one up again. */
		invalidate(fileIds: readonly number[]): void {
			const changed = new Set(fileIds)
			drop((key) => changed.has(key.fileId))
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
