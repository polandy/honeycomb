// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecisionIntent } from './decision-change.ts'
import type { Decision, DecisionField, StoredDecision } from './decision.ts'
import type { PictureId } from './picture-id.ts'

import { KEEP_RAW_INTENT } from './decision-change.ts'
import { UNDECIDED } from './decision.ts'

/** A field of a file whose write failed: the value written and the one shown after the failure. */
export interface FailedField {
	readonly fileId: PictureId
	readonly field: DecisionField
	readonly from: Decision[DecisionField]
	readonly to: Decision[DecisionField]
}

/** The failed fields by file and field, the newest failure of each. */
export type FailedWrites = ReadonlyMap<string, FailedField>

/** What a retry has left to do: values taken back to decide again, and sidecars that only lag behind. */
export interface RetryPlan {
	readonly redo: readonly { readonly field: DecisionField, readonly to: Decision[DecisionField], readonly fileIds: readonly PictureId[] }[]
	readonly rewrite: { readonly fields: readonly DecisionField[], readonly fileIds: readonly PictureId[] }
}

/** The fields of the rows whose write failed, each with the value the file shows now. */
export function failedFields(rows: readonly StoredDecision[], fields: readonly DecisionField[], shown: ReadonlyMap<PictureId, Decision>): FailedField[] {
	return rows.flatMap((row) => fields.map((field) => ({ fileId: row.fileId, field, from: (shown.get(row.fileId) ?? UNDECIDED)[field], to: row[field] })))
}

/** The failed writes with the newer failures put over them. */
export function withFailed(failed: FailedWrites, newer: readonly FailedField[]): FailedWrites {
	return new Map([...failed, ...newer.map((each) => [`${each.fileId}:${each.field}`, each] as const)])
}

/** What a retry would do now, leaving values changed since and files not listed alone; null with nothing to do. */
export function retryPlan(failed: FailedWrites, shown: (fileId: PictureId) => Decision | null): RetryPlan | null {
	const redo = new Map<string, { field: DecisionField, to: Decision[DecisionField], fileIds: PictureId[] }>()
	const fields = new Set<DecisionField>()
	const fileIds = new Set<PictureId>()
	for (const { fileId, field, from, to } of failed.values()) {
		if (shown(fileId)?.[field] !== from) {
			continue
		}
		if (from === to) {
			fields.add(field)
			fileIds.add(fileId)
			continue
		}
		const key = `${field}:${String(to)}`
		const group = redo.get(key) ?? { field, to, fileIds: [] }
		group.fileIds.push(fileId)
		redo.set(key, group)
	}
	return redo.size === 0 && fileIds.size === 0 ? null : { redo: [...redo.values()], rewrite: { fields: [...fields], fileIds: [...fileIds] } }
}

/** The decision that gives a picture showing another value the value `to` of the field. */
export function redoIntent(field: DecisionField, to: Decision[DecisionField]): DecisionIntent {
	// The one boolean field only toggles; the plan redoes it on pictures showing the other value.
	return typeof to === 'boolean' ? KEEP_RAW_INTENT : { kind: field, [field]: to } as DecisionIntent // cast: the plan pairs each field with its own values
}
