// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, GroupId, InputKind, ParamSpec } from './schema.ts'

import { adjustments } from './adjustments/index.ts'

const SCENE: Adjustment['domain'] = 'scene'
const RENDERED: InputKind = 'rendered'

/** Thrown when two registrations claim the same adjustment id, or a parameter id or crs name. */
export class DuplicateRegistrationError extends Error {
	constructor(what: string, name: string) {
		super(`Two registrations of the ${what} ${name}.`)
	}
}

/** Thrown when a scene-referred stage is registered for a rendered picture, which has no scene light. */
export class SceneStageError extends Error {
	constructor(id: string) {
		super(`The scene stage ${id} is registered for rendered pictures; only a RAW has a scene-referred head.`)
	}
}

/** Lookups over the registered adjustments; a kind narrows them to what exists for it. */
export interface Registry {
	params(kind?: InputKind): readonly ParamSpec[]
	byGroup(group: GroupId, kind?: InputKind): readonly Adjustment[]
	/** Pipeline order: 'scene' stages first, otherwise as registered. */
	ordered(kind?: InputKind): readonly Adjustment[]
}

/** Who holds an id or crs name: the table entry and the kinds it is registered for. */
interface Claim {
	readonly spec: ParamSpec
	readonly kinds: readonly InputKind[]
}

/** Fails when the name belongs to another entry, or to the same one for a shared kind. */
function claim(taken: Map<string, Claim>, what: string, name: string, next: Claim): void {
	const held = taken.get(name)
	if (held !== undefined && (held.spec !== next.spec || next.kinds.some((kind) => held.kinds.includes(kind)))) {
		throw new DuplicateRegistrationError(what, name)
	}
	taken.set(name, { spec: next.spec, kinds: [...held?.kinds ?? [], ...next.kinds] })
}

/** A registry of the given adjustments, in registration order. */
export function createRegistry(registered: readonly Adjustment[]): Registry {
	const ids = new Set<string>()
	const paramIds = new Map<string, Claim>()
	const crsNames = new Map<string, Claim>()
	for (const adjustment of registered) {
		if (ids.has(adjustment.id)) {
			throw new DuplicateRegistrationError('adjustment id', adjustment.id)
		}
		ids.add(adjustment.id)
		if (adjustment.domain === SCENE && adjustment.inputs.includes(RENDERED)) {
			throw new SceneStageError(adjustment.id)
		}
		for (const spec of adjustment.params) {
			const next = { spec, kinds: adjustment.inputs.filter((kind) => spec.inputs?.includes(kind) ?? true) }
			claim(paramIds, 'parameter id', spec.id, next)
			claim(crsNames, 'crs name', spec.crs, next)
		}
	}
	const pipeline = [...registered].sort((a, b) => Number(b.domain === SCENE) - Number(a.domain === SCENE))
	const ordered = (kind?: InputKind) => pipeline.filter((adjustment) => kind === undefined || adjustment.inputs.includes(kind))
	return {
		ordered,
		byGroup: (group, kind) => ordered(kind).filter((adjustment) => adjustment.group === group),
		params: (kind) => [...new Set(registered
			.filter((adjustment) => kind === undefined || adjustment.inputs.includes(kind))
			.flatMap((adjustment) => adjustment.params)
			.filter((spec) => kind === undefined || (spec.inputs?.includes(kind) ?? true)))],
	}
}

/** The registry of the adjustments honeycomb ships. */
export const registry = createRegistry(adjustments)
