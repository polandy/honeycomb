// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta } from './decision.ts'
import type { PictureId } from './picture-id.ts'

import { DECISION_FIELDS } from './decision.ts'

/** What another program gave a sidecar's fields: met in its bytes, and kept by an undo before. */
interface Foreign {
	readonly met: DecisionDelta
	readonly kept: DecisionDelta
}

/** A sidecar's ETag and decision as honeycomb last read or saved it. */
export type LastKnown = Decision & { readonly etag: string }

const NOTHING: Foreign = { met: {}, kept: {} }

/** Remembers per sidecar the values another program gave, also once honeycomb merged over them, so no undo resets them (XMP-003.61). */
export function foreignFields(lastKnown: (fileId: PictureId) => LastKnown | undefined) {
	const sidecars = new Map<PictureId, Foreign>()

	/** Notes what the sidecar states: a value unlike the last known one under a new ETag is another program's; one no longer stated is forgotten. A null `etag` says honeycomb held the bytes. */
	function met(fileId: PictureId, etag: string | null, stated: Decision) {
		const before = sidecars.get(fileId) ?? NOTHING
		const known = etag === null ? undefined : lastKnown(fileId)
		const changed = known === undefined || known.etag === etag ? {} : differing(stated, known)
		sidecars.set(fileId, { met: { ...agreeing(before.met, stated), ...changed }, kept: agreeing(before.kept, stated) })
	}

	/** The values an undo to `target` leaves in the sidecar: another program's, unless it is what the undone step wrote, and those an undo kept before. */
	function spared(fileId: PictureId, expected: DecisionDelta, target: DecisionDelta, stated: Decision): DecisionDelta {
		const { met: foreign, kept } = sidecars.get(fileId) ?? NOTHING
		const others = { ...differing(agreeing(foreign, stated), expected), ...agreeing(kept, stated) }
		const left = only(differing(others, target), expected)
		sidecars.set(fileId, { met: foreign, kept: { ...kept, ...left } })
		return left
	}

	return { met, spared }
}

/** The fields of the values that hold another value in `other`. */
function differing(values: DecisionDelta, other: DecisionDelta): DecisionDelta {
	return picked(values, (field) => values[field] !== other[field])
}

/** The fields of the values that `stated` holds too. */
function agreeing(values: DecisionDelta, stated: Decision): DecisionDelta {
	return picked(values, (field) => values[field] === stated[field])
}

/** The fields of the values that `other` names. */
function only(values: DecisionDelta, other: DecisionDelta): DecisionDelta {
	return picked(values, (field) => field in other)
}

/** The fields of the values that pass the test. */
function picked(values: DecisionDelta, passes: (field: keyof Decision) => boolean): DecisionDelta {
	return Object.fromEntries(DECISION_FIELDS.filter((field) => field in values && passes(field)).map((field) => [field, values[field]]))
}
