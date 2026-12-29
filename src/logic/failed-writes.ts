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

/** Files whose sidecars lag behind in the same fields. */
export interface Rewrite {
	readonly fields: readonly DecisionField[]
	readonly fileIds: readonly PictureId[]
}

/** What a retry has left to do: values taken back to decide again, and sidecars that only lag behind. */
export interface RetryPlan {
	readonly redo: readonly { readonly field: DecisionField, readonly to: Decision[DecisionField], readonly fileIds: readonly PictureId[] }[]
	/** The files by the fields each lags behind in. */
	readonly rewrite: readonly Rewrite[]
}

/** The fields of the rows whose write failed, each with the value the file shows now. */
export function failedFields(rows: readonly StoredDecision[], fields: readonly DecisionField[], shown: ReadonlyMap<PictureId, Decision>): FailedField[] {
	return rows.flatMap((row) => fields.map((field) => ({ fileId: row.fileId, field, from: (shown.get(row.fileId) ?? UNDECIDED)[field], to: row[field] })))
}

/** The failed writes with the newer failures put over them. */
export function withFailed(failed: FailedWrites, newer: readonly FailedField[]): FailedWrites {
	return new Map([...failed, ...newer.map((each) => [`${each.fileId}:${each.field}`, each] as const)])
}

/** What a retry would do now, leaving values changed since, files not listed and fields no sidecar takes alone; null with nothing to do. */
export function retryPlan(failed: FailedWrites, shown: (fileId: PictureId) => Decision | null, inSidecar: (field: DecisionField) => boolean = () => true): RetryPlan | null {
	const redo = new Map<string, { field: DecisionField, to: Decision[DecisionField], fileIds: PictureId[] }>()
	const lagging = new Map<PictureId, DecisionField[]>()
	for (const { fileId, field, from, to } of failed.values()) {
		if (shown(fileId)?.[field] !== from) {
			continue
		}
		if (from !== to) {
			const key = `${field}:${String(to)}`
			const group = redo.get(key) ?? { field, to, fileIds: [] }
			group.fileIds.push(fileId)
			redo.set(key, group)
		} else if (inSidecar(field)) {
			lagging.set(fileId, [...lagging.get(fileId) ?? [], field])
		}
	}
	return redo.size === 0 && lagging.size === 0 ? null : { redo: [...redo.values()], rewrite: rewritesOf(lagging) }
}

/** The files grouped by their lagging fields. */
function rewritesOf(lagging: ReadonlyMap<PictureId, readonly DecisionField[]>): Rewrite[] {
	const groups = new Map<string, { fields: readonly DecisionField[], fileIds: PictureId[] }>()
	for (const [fileId, fields] of lagging) {
		const key = fields.join()
		const group = groups.get(key) ?? { fields, fileIds: [] }
		group.fileIds.push(fileId)
		groups.set(key, group)
	}
	return [...groups.values()]
}

/** The decision that gives a picture showing another value the value `to` of the field. */
export function redoIntent(field: DecisionField, to: Decision[DecisionField]): DecisionIntent {
	// The one boolean field only toggles; the plan redoes it on pictures showing the other value.
	return typeof to === 'boolean' ? KEEP_RAW_INTENT : { kind: field, [field]: to } as DecisionIntent // cast: the plan pairs each field with its own values
}
