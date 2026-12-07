// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureFile } from './delete-summary.ts'
import type { MoveFailure, MoveResponseFile } from './move-report.ts'
import type { PictureId } from './picture-id.ts'

import { isMoveFailure, moveFailureOf } from './move-report.ts'

/** The format version of the stored record; a record of another version is dropped (MOVE-003.13). */
const RECORD_VERSION = 1

/** How long a record counts as an interrupted move, in seconds (MOVE-003.13). */
export const MOVE_RECORD_MAX_AGE_S = 24 * 60 * 60

/** A sent file's state: not started (`null`), moved, or failed with its result. */
export type RecordedState = MoveFailure | 'moved' | null

/** A running move's progress: when it started and each sent file's state, by file id; no name or path (MOVE-003.9). */
export interface MoveRecord {
	readonly at: number
	readonly files: ReadonlyMap<PictureId, RecordedState>
}

/** How many files of a record moved, failed and were not started. */
export interface RecordCounts {
	readonly moved: number
	readonly failed: number
	readonly notStarted: number
}

/** A failed or not started file of an interrupted move, named from the listing when it holds it. */
export interface InterruptedRow {
	readonly fileId: PictureId
	readonly file: PictureFile | null
	readonly result: MoveFailure | null
}

/** The storage key of the user's record. */
export function moveRecordKey(user: string): string {
	return `honeycomb.move-record.${user}`
}

/** The record of a move about to send these files, at `at` in Unix seconds. */
export function startedRecord(fileIds: readonly PictureId[], at: number): MoveRecord {
	return { at, files: new Map(fileIds.map((fileId) => [fileId, null])) }
}

/** The record with the answered files moved or failed as the move report counts them (MOVE-003.6). */
export function answeredRecord(record: MoveRecord, answers: readonly (readonly MoveResponseFile[])[]): MoveRecord {
	const files = new Map(record.files)
	for (const answer of answers.flat()) {
		if (files.has(answer.fileId)) {
			files.set(answer.fileId, moveFailureOf(answer) ?? 'moved')
		}
	}
	return { at: record.at, files }
}

/** The record as stored: ids grouped by state, so 20,000 files stay well under 1 MB (MOVE-003.10). */
export function recordText(record: MoveRecord): string {
	const pending: PictureId[] = []
	const moved: PictureId[] = []
	const failed: Partial<Record<MoveFailure, PictureId[]>> = {}
	for (const [fileId, state] of record.files) {
		if (state === null) {
			pending.push(fileId)
		} else if (state === 'moved') {
			moved.push(fileId)
		} else {
			(failed[state] ??= []).push(fileId)
		}
	}
	return JSON.stringify({ v: RECORD_VERSION, at: record.at, p: pending, m: moved, f: failed })
}

/** Whether the value is an array of file ids. */
const isIds = (value: unknown): value is PictureId[] => Array.isArray(value) && value.every((id) => Number.isSafeInteger(id))

/** The stored record if it is of this version, at most a day old at `now` and has a file not started; else null (MOVE-003.13). */
export function interruptedRecord(text: string, now: number): MoveRecord | null {
	let stored: unknown
	try {
		stored = JSON.parse(text)
	} catch {
		return null
	}
	if (typeof stored !== 'object' || stored === null) {
		return null
	}
	const { v, at, p, m, f } = stored as Record<string, unknown>
	if (v !== RECORD_VERSION || typeof at !== 'number' || now - at > MOVE_RECORD_MAX_AGE_S || !isIds(p) || p.length === 0 || !isIds(m) || typeof f !== 'object' || f === null) {
		return null
	}
	const failed = Object.entries(f)
	if (!failed.every(([result, ids]) => isMoveFailure(result) && isIds(ids))) {
		return null
	}
	const files = new Map<PictureId, RecordedState>([...p.map((id) => [id, null] as const), ...m.map((id) => [id, 'moved'] as const)])
	for (const [result, ids] of failed as [MoveFailure, PictureId[]][]) {
		ids.forEach((id) => files.set(id, result))
	}
	return { at, files }
}

/** How many files of the record moved, failed and were not started. */
export function recordCounts(record: MoveRecord): RecordCounts {
	const states = [...record.files.values()]
	const moved = states.filter((state) => state === 'moved').length
	const notStarted = states.filter((state) => state === null).length
	return { moved, failed: states.length - moved - notStarted, notStarted }
}

/** The failed and not started files of the record by file id, each named from the listed files by file id (MOVE-003.12). */
export function interruptedRows(record: MoveRecord, listed: readonly PictureFile[]): InterruptedRow[] {
	const byId = new Map(listed.map((file) => [file.entry.fileId, file]))
	const rows: InterruptedRow[] = []
	for (const [fileId, state] of record.files) {
		if (state !== 'moved') {
			rows.push({ fileId, file: byId.get(fileId) ?? null, result: state })
		}
	}
	return rows.sort((a, b) => a.fileId - b.fileId)
}
