// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PictureId } from './picture-id.ts'

import { RateLimitedError } from './retry-after.ts'

/** How a queued save ended; `unsaved` are its rows that no later save stored. */
export type SaveResult<Row> = { readonly ok: true } | { readonly ok: false, readonly error: unknown, readonly unsaved: readonly Row[] }

/** How a queue tells its rows apart, and how it waits out a save the server limits. */
export interface SaveQueueOptions<Row, Key> {
	/** Rows with the same key replace each other; the newest wins. */
	readonly key: (row: Row) => Key
	/** Resolves after the given seconds; without it a limited save fails like any other. */
	readonly wait?: (seconds: number) => Promise<void>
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

/** Sends saves one at a time, coalescing rows newest per key; failures answer newest first so putting them back restores the server (DECISIONS-001.14, .15). */
export function saveQueue<Row, Key>(send: (rows: readonly Row[]) => Promise<void>, { key, wait }: SaveQueueOptions<Row, Key>): (rows: readonly Row[]) => Promise<SaveResult<Row>> {
	let sending = false
	let waiting: Waiting<Row>[] = []
	let failed: Failed<Row>[] = []

	/** Sends the rows, and again after each wait a limited save asks for. */
	async function sendWaiting(rows: readonly Row[]): Promise<void> {
		for (;;) {
			try {
				return await send(rows)
			} catch (error) {
				if (wait === undefined || !(error instanceof RateLimitedError)) {
					throw error
				}
				await wait(error.seconds)
			}
		}
	}

	/** Sends what waits, or answers the failed saves once nothing does. */
	function next() {
		if (waiting.length === 0) {
			const answered = failed.reverse()
			failed = []
			answered.forEach(({ waiting: { answer }, error, unsaved }) => answer({ ok: false, error, unsaved }))
			return
		}
		const batch = waiting
		waiting = []
		const rows = new Map(batch.flatMap((entry) => entry.rows.map((row) => [key(row), row] as const)))
		sending = true
		void sendWaiting([...rows.values()]).then(() => {
			failed.forEach((entry) => {
				entry.unsaved = entry.unsaved.filter((row) => !rows.has(key(row)))
			})
			batch.forEach(({ answer }) => answer({ ok: true }))
		}, (error: unknown) => {
			const left = error instanceof PartialSaveError ? new Set((error.unsaved as readonly Row[]).map(key)) : null
			const cause = left === null ? error : (error as PartialSaveError<Row>).cause
			failed.push(...batch.map((entry) => ({ waiting: entry, error: cause, unsaved: left === null ? entry.rows : entry.rows.filter((row) => left.has(key(row))) })))
		}).finally(() => {
			sending = false
			next()
		})
	}

	return (rows) => new Promise((answer) => {
		waiting.push({ rows, answer })
		if (!sending) {
			next()
		}
	})
}
