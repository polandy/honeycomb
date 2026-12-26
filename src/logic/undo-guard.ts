// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta, DecisionField } from './decision.ts'

import { DECISION_FIELDS } from './decision.ts'

/** How many decisions of the field no undo in the same pass took back, and the value the first undo beyond them found written. */
interface FieldGuard {
	readonly own: number
	readonly undone?: DecisionDelta
}

/** The guards of a picture's fields in a pass. */
export type UndoGuards = ReadonlyMap<DecisionField, FieldGuard>

/** The guards after a step on the fields: a decision, or an undo of a step that had written `undoes` (XMP-003.61). */
export function guardedBy(guards: UndoGuards, fields: readonly DecisionField[], undoes: Decision | null): UndoGuards {
	const next = new Map(guards)
	for (const field of fields) {
		const { own, undone } = guards.get(field) ?? { own: 0 }
		const kept = undone === undefined ? {} : { undone }
		if (undoes === null) {
			next.set(field, { own: own + 1, ...kept })
		} else if (own > 0) {
			next.set(field, { own: own - 1, ...kept })
		} else {
			next.set(field, { own, undone: undone ?? { [field]: undoes[field] } })
		}
	}
	return next
}

/** What the sidecars must still state for each field only undone: what the undone step wrote, or the target when that was never written; none for a field decided. */
export function expectedBy(guards: UndoGuards, target: DecisionDelta): DecisionDelta {
	return Object.assign({}, ...[...guards].filter(([, { own }]) => own === 0).map(([field, { undone }]) => undone ?? { [field]: target[field] }))
}

/** The values of the expected fields the sidecar states otherwise, neither as expected nor as the undo sets them. */
export function changedElsewhere(expected: DecisionDelta, target: DecisionDelta, stated: Decision): DecisionDelta {
	const fields = DECISION_FIELDS.filter((field) => field in expected && stated[field] !== expected[field] && stated[field] !== target[field])
	return Object.fromEntries(fields.map((field) => [field, stated[field]]))
}

/** The delta without the fields of the other. */
export function withoutFields(delta: DecisionDelta, others: DecisionDelta): DecisionDelta {
	return Object.fromEntries(Object.entries(delta).filter(([field]) => !(field in others)))
}
