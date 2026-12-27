// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta, DecisionField, StoredDecision } from './decision.ts'
import type { PictureId } from './picture-id.ts'

import { takenBack } from './decision-change.ts'
import { UNDECIDED } from './decision.ts'

/** The outcome of a write not saved. */
export const WRITE_FAILED = 'failed'
/** The outcome of a write that ended without an answer. */
export const WRITE_UNKNOWN = 'unknown'

/** How a file's write ended: saved, except the fields a sidecar `stated` otherwise, not saved, or not known. */
export type WriteOutcome = { readonly stated: DecisionDelta } | typeof WRITE_FAILED | typeof WRITE_UNKNOWN

/** What the sidecars last held of a file's fields, and how many writes of each field are unanswered. */
interface FileFields {
	base: Decision
	readonly writes: Map<DecisionField, number>
}

/** Keeps per file and field the value the sidecars held before the oldest unanswered write, so failed writes go back to it and never to a value in between (XMP-008.28). */
export function unansweredFields() {
	const files = new Map<PictureId, FileFields>()

	/** Notes a write of the rows' fields over the decisions `before`. */
	function sent(rows: readonly StoredDecision[], before: ReadonlyMap<PictureId, Decision>, fields: readonly DecisionField[]) {
		for (const { fileId } of rows) {
			const earlier = before.get(fileId) ?? UNDECIDED
			const file = files.get(fileId) ?? { base: earlier, writes: new Map<DecisionField, number>() }
			files.set(fileId, file)
			for (const field of fields) {
				const writes = file.writes.get(field) ?? 0
				if (writes === 0) {
					file.base = { ...file.base, [field]: earlier[field] }
				}
				file.writes.set(field, writes + 1)
			}
		}
	}

	/** Settles the write and answers the rows to show again: the fields not saved that no newer write holds and that still show what was written. */
	function answered(decisions: ReadonlyMap<PictureId, Decision>, rows: readonly StoredDecision[], fields: readonly DecisionField[], outcomeOf: (fileId: PictureId) => WriteOutcome): StoredDecision[] {
		return rows.flatMap((row) => {
			const file = files.get(row.fileId)
			if (file === undefined) {
				return []
			}
			const back = fields.filter((field) => settle(file, row, field, outcomeOf(row.fileId)))
			if (file.writes.size === 0) {
				files.delete(row.fileId)
			}
			return back.length === 0 ? [] : takenBack(decisions, [row], new Map([[row.fileId, file.base]]), back)
		})
	}

	return { sent, answered }
}

/** Counts the field's write as answered; whether the field goes back to its base. */
function settle(file: FileFields, row: Decision, field: DecisionField, outcome: WriteOutcome): boolean {
	const left = (file.writes.get(field) ?? 1) - 1
	if (left === 0) {
		file.writes.delete(field)
	} else {
		file.writes.set(field, left)
	}
	if (typeof outcome === 'string') {
		return outcome === WRITE_FAILED && left === 0
	}
	const kept = field in outcome.stated ? outcome.stated : row
	file.base = { ...file.base, [field]: kept[field] }
	return field in outcome.stated && left === 0
}
