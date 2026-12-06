// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from './decision.ts'
import type { PictureId } from './picture-id.ts'

import { UNDECIDED } from './decision.ts'
import { RequestTimeoutError } from './timed-request.ts'

/** The flag fields of a file. */
export type FlagState = Pick<Decision, 'flag' | 'keepRaw'>

/** A file's flag fields, as a save sends them. */
export interface SentFlag extends FlagState {
	readonly fileId: PictureId
}

/** A file's flag as the server holds it (DECISIONS-001.45). */
export interface HeldFlag extends SentFlag {
	readonly updatedAt: number
}

/** The rows of a save settled by the server's flags, and the state the server holds of each unsaved row with a server row. */
export interface SettledFlags<Row> {
	readonly saved: Row[]
	readonly unsaved: Row[]
	readonly held: ReadonlyMap<PictureId, FlagState>
}

/** Whether a failed request may still have reached the server: it timed out or got no answer. */
export function isUnanswered(error: unknown): boolean {
	if (error instanceof RequestTimeoutError) {
		return true
	}
	return typeof error === 'object' && error !== null && 'isAxiosError' in error && error.isAxiosError === true && (!('response' in error) || error.response === undefined)
}

/** Settles the rows of a save without an answer: saved where the server holds the sent state, unsaved otherwise (DECISIONS-001.44). */
export function settledFlags<Row extends SentFlag>(sent: readonly Row[], held: readonly HeldFlag[]): SettledFlags<Row> {
	const byFileId = new Map(held.map((row) => [row.fileId, row]))
	const holds = (row: Row) => byFileId.get(row.fileId)?.flag === row.flag && byFileId.get(row.fileId)?.keepRaw === row.keepRaw
	const unsaved = sent.filter((row) => !holds(row))
	const known = unsaved.flatMap(({ fileId }) => {
		const server = byFileId.get(fileId)
		return server === undefined ? [] : [[fileId, { flag: server.flag, keepRaw: server.keepRaw }] as const]
	})
	return { saved: sent.filter(holds), unsaved, held: new Map(known) }
}

/** The earlier decisions with the state the server holds put over them, to take a row back to. */
export function withHeldFlags(before: ReadonlyMap<PictureId, Decision>, held: ReadonlyMap<PictureId, FlagState | null>): Map<PictureId, Decision> {
	const next = new Map(before)
	held.forEach((state, fileId) => {
		if (state !== null) {
			next.set(fileId, { ...(before.get(fileId) ?? UNDECIDED), ...state })
		}
	})
	return next
}
