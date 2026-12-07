// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureFile } from '../logic/delete-summary.ts'
import type { InterruptedRow, MoveRecord } from '../logic/move-record.ts'
import type { MoveResponseFile } from '../logic/move-report.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { TextStore } from '../shared/logged-storage.ts'
import type { MoveRecorder } from './move-flow-context.ts'

import { computed, shallowRef } from 'vue'
import { answeredRecord, interruptedRecord, interruptedRows, moveRecordKey, recordCounts, recordText, startedRecord } from '../logic/move-record.ts'

/** What the move record reads and writes: the tab's storage, the logged-in user, the clock in Unix seconds and the listed files. */
export interface MoveRecordSeams {
	readonly store: TextStore
	readonly user: string | null
	readonly now: () => number
	readonly listed: () => readonly PictureFile[]
}

/** The report of an interrupted move: how many files moved, and the failed and not started ones. */
export interface InterruptedReport {
	readonly moved: number
	readonly rows: readonly InterruptedRow[]
}

/** Keeps a running move's progress in the tab's storage and offers the report of one a reload interrupted (MOVE-003.9–.14). */
export function useMoveRecord(seams: MoveRecordSeams) {
	const key = seams.user === null ? null : moveRecordKey(seams.user)
	const interrupted = shallowRef<MoveRecord | null>(restore())
	const report = shallowRef<InterruptedReport | null>(null)
	let running: MoveRecord | null = null

	/** The stored interrupted move, if any; any other stored record is removed. */
	function restore(): MoveRecord | null {
		const text = key === null ? null : seams.store.read(key)
		if (text === null) {
			return null
		}
		const record = interruptedRecord(text, seams.now())
		if (record === null) {
			seams.store.remove(key!)
		}
		return record
	}

	/** Stores the running move's record. */
	function store(record: MoveRecord) {
		running = record
		if (key !== null) {
			seams.store.write(key, recordText(record))
		}
	}

	/** Forgets the interrupted move; its record stays while a move runs, which has overwritten it. */
	function forget() {
		interrupted.value = null
		report.value = null
		if (key !== null && running === null) {
			seams.store.remove(key)
		}
	}

	const recorder: MoveRecorder = {
		start: (fileIds: readonly PictureId[]) => store(startedRecord(fileIds, seams.now())),
		answered: (answers: readonly (readonly MoveResponseFile[])[]) => {
			if (running !== null) {
				store(answeredRecord(running, answers))
			}
		},
		end: () => {
			running = null
			if (key !== null) {
				seams.store.remove(key)
			}
		},
	}

	return {
		...recorder,
		/** The counts of the interrupted move while its notice shows. */
		notice: computed(() => (interrupted.value === null || report.value !== null ? null : recordCounts(interrupted.value))),
		report,
		/** Opens the report of the interrupted move, naming its files from the current listing. */
		showReport: () => {
			if (interrupted.value !== null) {
				report.value = { moved: recordCounts(interrupted.value).moved, rows: interruptedRows(interrupted.value, seams.listed()) }
			}
		},
		closeReport: forget,
		dismiss: forget,
	}
}

/** The move record and its interrupted notice. */
export type MoveRecordFlow = ReturnType<typeof useMoveRecord>
