// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PictureId } from './picture-id.ts'

import { inChunks, KEEPALIVE_QUOTA, KEEPALIVE_ROWS } from './request-chunks.ts'
import { MAX_RETRY_AFTER_SECONDS, RateLimitedError } from './retry-after.ts'

/** How a queued save ended; `unsaved` are its rows that no later save stored. */
export type SaveResult<Row> = { readonly ok: true } | { readonly ok: false, readonly error: unknown, readonly unsaved: readonly Row[] }

/** How a queue tells its rows apart, and how it waits out a save the server limits. */
export interface SaveQueueOptions<Row, Key> {
	/** Rows with the same key replace each other; the newest wins. */
	readonly key: (row: Row) => Key
	/** Resolves after the given seconds; without it a limited save fails like any other. */
	readonly wait?: (seconds: number) => Promise<void>
	/** Hears the count of rows waiting or sent each time it may have changed. */
	readonly onPending?: (rows: number) => void
	/** Hears why a repeat of a save in flight, sent as the page hides, failed. */
	readonly onResendFailed?: (error: unknown) => void
	/** The bytes a row takes in a request as sent, its separator included; the row's own JSON without it. */
	readonly rowBytes?: (row: Row) => number
	/** The bytes a request takes beside its rows. */
	readonly requestBytes?: number
}

/** Queues rows to save; `pending()` counts the rows waiting or sent, coalesced per key; `flushNow()` sends the waiting rows at once as `keepalive` for a hiding page. */
export interface SaveQueue<Row> {
	(rows: readonly Row[]): Promise<SaveResult<Row>>
	readonly pending: () => number
	readonly flushNow: () => void
}

/** The key of a row stored per file. */
export function byFileId(row: { readonly fileId: PictureId }): PictureId {
	return row.fileId
}

/** Thrown by a send that stored part of its rows: `unsaved` are those it did not, `cause` the failure. */
export class PartialSaveError<Row> extends Error {
	constructor(readonly unsaved: readonly Row[], cause: unknown) {
		super('A save stored only part of its rows.', { cause })
	}
}

interface Waiting<Row> {
	readonly rows: readonly Row[]
	readonly answer: (result: SaveResult<Row>) => void
}

interface Failed<Row> {
	readonly waiting: Waiting<Row>
	readonly error: unknown
	unsaved: readonly Row[]
}

const encoder = new TextEncoder()

/** The bytes a value takes in a request body. */
export function encodedBytes(row: unknown): number {
	return encoder.encode(JSON.stringify(row)).length
}

/** Sends saves one at a time, coalescing rows newest per key; failures answer newest first so putting them back restores the server (DECISIONS-001.14, .15); a flush now sends what waits beside the save in flight, in `keepalive` requests of `KEEPALIVE_ROWS` within `KEEPALIVE_QUOTA` bytes together, the rest waits (XMP-008.20). */
export function saveQueue<Row, Key>(send: (rows: readonly Row[], keepalive: boolean) => Promise<void>, { key, wait, onPending = () => {}, onResendFailed = () => {}, rowBytes = encodedBytes, requestBytes = 0 }: SaveQueueOptions<Row, Key>): SaveQueue<Row> {
	let inFlight = 0
	let sent = 0
	let waiting: Waiting<Row>[] = []
	let failed: Failed<Row>[] = []
	const flying = new Set<ReadonlyMap<Key, Row>>()

	/** The rows sent and the distinct keys waiting. */
	function pending(): number {
		return sent + new Set(waiting.flatMap((entry) => entry.rows.map(key))).size
	}

	/** Sends the rows, and again after each wait a limited save asks for, at most `MAX_RETRY_AFTER_SECONDS`. */
	async function sendWaiting(rows: readonly Row[], keepalive: boolean): Promise<void> {
		for (;;) {
			try {
				return await send(rows, keepalive)
			} catch (error) {
				if (wait === undefined || !(error instanceof RateLimitedError)) {
					throw error
				}
				await wait(Math.min(error.seconds, MAX_RETRY_AFTER_SECONDS))
			}
		}
	}

	/** Takes what waits, its rows newest per key. */
	function takeWaiting() {
		const batch = waiting
		waiting = []
		return { batch, rows: new Map(batch.flatMap((entry) => entry.rows.map((row) => [key(row), row] as const))) }
	}

	/** Sends the rows in the requests given together, then answers the batch: saved, or failed with the rows of the failed requests. */
	function dispatch(batch: readonly Waiting<Row>[], rows: ReadonlyMap<Key, Row>, requests: readonly (readonly Row[])[], keepalive: boolean) {
		inFlight += 1
		sent += rows.size
		if (!keepalive) {
			flying.add(rows)
		}
		void Promise.allSettled(requests.map((request) => sendWaiting(request, keepalive))).then((results) => {
			const left = new Set<Key>()
			const errors: unknown[] = []
			results.forEach((result, index) => {
				if (result.status === 'rejected') {
					const partial = result.reason instanceof PartialSaveError
					errors.push(partial ? (result.reason as PartialSaveError<Row>).cause : result.reason)
					;(partial ? (result.reason as PartialSaveError<Row>).unsaved : requests[index]!).forEach((row) => left.add(key(row)))
				}
			})
			failed.forEach((entry) => {
				entry.unsaved = entry.unsaved.filter((row) => !rows.has(key(row)) || left.has(key(row)))
			})
			if (errors.length === 0) {
				batch.forEach(({ answer }) => answer({ ok: true }))
			} else {
				failed.push(...batch.map((entry) => ({ waiting: entry, error: errors[0], unsaved: entry.rows.filter((row) => left.has(key(row))) })))
			}
		}).then(release, release)

		/** Frees the queue for the next save, whether answering went through or not. */
		function release() {
			inFlight -= 1
			sent -= rows.size
			flying.delete(rows)
			next()
			onPending(pending())
		}
	}

	/** Sends what waits once nothing is in flight, or answers the failed saves once nothing waits either. */
	function next() {
		if (inFlight > 0) {
			return
		}
		if (waiting.length === 0) {
			const answered = failed.reverse()
			failed = []
			answered.forEach(({ waiting: { answer }, error, unsaved }) => answer({ ok: false, error, unsaved }))
			return
		}
		const { batch, rows } = takeWaiting()
		dispatch(batch, rows, [[...rows.values()]], false)
	}

	/** Sends what waits at once, beside the save in flight, as `keepalive` requests a hiding page still sends; rows past the quota wait for the next save. */
	function flushNow() {
		const again = takeFlying()
		sendAgain(again, KEEPALIVE_QUOTA - flushWaiting())
	}

	/** Sends what waits as `keepalive` requests; the bytes of the rows sent. */
	function flushWaiting(): number {
		if (waiting.length === 0) {
			return 0
		}
		const { batch, rows } = takeWaiting()
		const all = [...rows.values()]
		const { fits, bytes } = fitting(all, KEEPALIVE_QUOTA)
		if (fits.length === all.length) {
			dispatch(batch, rows, inChunks(fits, KEEPALIVE_ROWS), true)
		} else {
			const sentKeys = new Set(fits.map(key))
			const leftover = all.filter((row) => !sentKeys.has(key(row)))
			const parts: SaveResult<Row>[] = []
			const settle = (result: SaveResult<Row>) => {
				parts.push(result)
				if (parts.length === 2) {
					batch.forEach(({ rows: own, answer }) => answer(combined(own, parts)))
				}
			}
			dispatch([{ rows: fits, answer: settle }], new Map(fits.map((row) => [key(row), row] as const)), inChunks(fits, KEEPALIVE_ROWS), true)
			waiting.push({ rows: leftover, answer: settle })
		}
		onPending(pending())
		return Math.min(bytes, KEEPALIVE_QUOTA)
	}

	/** The first rows whose requests of `KEEPALIVE_ROWS` stay within the quota together, and the bytes of all rows. */
	function fitting(rows: readonly Row[], quota: number) {
		let bytes = 0
		const fits = rows.filter((row, at) => (bytes += rowBytes(row) + (at % KEEPALIVE_ROWS === 0 ? requestBytes : 0)) <= quota)
		return { fits, bytes }
	}

	/** The rows of saves in flight with no newer row waiting, once; a leaving page cancels a plain request (XMP-008.20). */
	function takeFlying(): Row[] {
		const newer = new Set(waiting.flatMap((entry) => entry.rows.map(key)))
		const again = new Map<Key, Row>()
		flying.forEach((rows) => rows.forEach((row, rowKey) => newer.has(rowKey) || again.set(rowKey, row)))
		flying.clear()
		return [...again.values()]
	}

	/** Sends rows again as `keepalive` within the quota left; whole states, so the repeat is harmless and the original save answers; a failed repeat is only reported to `onResendFailed`. */
	function sendAgain(all: readonly Row[], quota: number) {
		const { fits } = fitting(all, quota)
		Promise.all(inChunks(fits, KEEPALIVE_ROWS).map((request) => sendWaiting(request, true))).catch(onResendFailed)
	}

	/** One entry's result over both parts of a split flush: ok, or the first error with the entry's rows no part stored. */
	function combined(own: readonly Row[], parts: readonly SaveResult<Row>[]): SaveResult<Row> {
		const errors = parts.filter((part) => !part.ok)
		if (errors.length === 0) {
			return { ok: true }
		}
		const unsaved = new Set(errors.flatMap((part) => part.ok ? [] : part.unsaved.map(key)))
		return { ok: false, error: errors[0]!.ok ? undefined : errors[0]!.error, unsaved: own.filter((row) => unsaved.has(key(row))) }
	}

	return Object.assign((rows: readonly Row[]) => new Promise<SaveResult<Row>>((answer) => {
		waiting.push({ rows, answer })
		next()
		onPending(pending())
	}), { pending, flushNow })
}
