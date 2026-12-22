// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, GroupId, InputKind, ParamSpec } from './schema.ts'

import { adjustments } from './adjustments/index.ts'

const SCENE: Adjustment['domain'] = 'scene'

/** Thrown when two registrations claim the same id or crs name. */
export class DuplicateRegistrationError extends Error {
	constructor(what: string, name: string) {
		super(`Two registrations of the ${what} ${name}.`)
	}
}

/** Lookups over the registered adjustments; a kind narrows them to what exists for it. */
export interface Registry {
	params(kind?: InputKind): readonly ParamSpec[]
	byGroup(group: GroupId, kind?: InputKind): readonly Adjustment[]
	/** Pipeline order: 'scene' stages first, otherwise as registered. */
	ordered(kind?: InputKind): readonly Adjustment[]
}

/** Fails on the second use of a name. */
function claim(taken: Set<string>, what: string, name: string): void {
	if (taken.has(name)) {
		throw new DuplicateRegistrationError(what, name)
	}
	taken.add(name)
}

/** A registry of the given adjustments, in registration order. */
export function createRegistry(registered: readonly Adjustment[]): Registry {
	const ids = new Set<string>()
	const paramIds = new Set<string>()
	const crsNames = new Set<string>()
	for (const adjustment of registered) {
		claim(ids, 'adjustment id', adjustment.id)
		for (const spec of adjustment.params) {
			claim(paramIds, 'parameter id', spec.id)
			claim(crsNames, 'crs name', spec.crs)
		}
	}
	const pipeline = [...registered].sort((a, b) => Number(b.domain === SCENE) - Number(a.domain === SCENE))
	const ordered = (kind?: InputKind) => pipeline.filter((adjustment) => kind === undefined || adjustment.inputs.includes(kind))
	return {
		ordered,
		byGroup: (group, kind) => ordered(kind).filter((adjustment) => adjustment.group === group),
		params: (kind) => registered
			.filter((adjustment) => kind === undefined || adjustment.inputs.includes(kind))
			.flatMap((adjustment) => adjustment.params)
			.filter((spec) => kind === undefined || (spec.inputs?.includes(kind) ?? true)),
	}
}

/** The registry of the adjustments honeycomb ships. */
export const registry = createRegistry(adjustments)
