// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TargetFolder } from './move-plan.ts'

import { joinPath } from './move-plan.ts'

/** Whether a landing folder is the chosen target, already exists, or the move creates it; null while unknown. */
export type LandingState = 'chosen' | 'exists' | 'new' | null

/** One folder of the path the first picture lands in. */
export interface LandingSegment {
	readonly name: string
	readonly state: LandingState
}

/** The folders whose children tell whether each subfolder below the target exists (MOVE-004.35). */
export function landingFolders(target: string, relative: string): string[] {
	const names = splitPath(relative)
	return names.map((_, at) => joinPath(target, names.slice(0, at).join('/')))
}

/** The target's folders, tagged chosen, then each subfolder tagged exists or new as the probed folders tell (MOVE-004.35). */
export function landingSegments(target: string, relative: string, folders: readonly TargetFolder[] | null): LandingSegment[] {
	const chosen = splitPath(target).map((name): LandingSegment => ({ name, state: 'chosen' }))
	const names = splitPath(relative)
	const childrenOf = new Map((folders ?? []).map((folder) => [folder.path, new Set(folder.children.map((child) => child.name.toLowerCase()))]))
	let state: LandingState = 'exists'
	const below = names.map((name, at): LandingSegment => {
		if (state !== 'new') {
			const children = childrenOf.get(joinPath(target, names.slice(0, at).join('/')))
			state = children === undefined ? null : children.has(name.toLowerCase()) ? 'exists' : 'new'
		}
		return { name, state }
	})
	return [...chosen, ...below]
}

/** The non-empty names of a path. */
function splitPath(path: string): string[] {
	return path.split('/').filter((name) => name !== '')
}
