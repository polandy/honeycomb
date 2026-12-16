// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { Filters, RatingComparison } from './picture-filter.ts'

import { activeFilterCount, isDefaultFlags } from './picture-filter.ts'

/** Where a tap on a segment of the loupe's context line leads (LOUPE-001.41). */
export type ContextTarget
	= | { readonly kind: 'folder', readonly path: string }
		| { readonly kind: 'library' }
		| { readonly kind: 'grid' }
		| { readonly kind: 'year', readonly year: number }

/** One segment of the context line; `to` is null where a tap leads nowhere. */
export interface ContextSegment {
	readonly label: string
	readonly to: ContextTarget | null
}

/** What the loupe's context line shows: the segments and the open folder's state, null where there is none. */
export interface LoupeContext {
	readonly segments: readonly ContextSegment[]
	readonly state: 'open' | 'done' | null
}

/** A segment's name split so the head shrinks behind an ellipsis and the tail always shows. */
export interface MiddleCut {
	readonly head: string
	readonly tail: string
}

/** The cull's active filter as the line names it: the flags, the rating, or how many filters. */
export type CullFilterName
	= | { readonly kind: 'flags', readonly flags: readonly Flag[] }
		| { readonly kind: 'rating', readonly rating: number, readonly comparison: RatingComparison }
		| { readonly kind: 'count', readonly count: number }

/** The flags in the flag filter's order. */
const FLAG_ORDER: readonly Flag[] = ['picked', 'unflagged', 'rejected']
/** How many characters of the last segment always show, its meaningful end. */
const KEPT_TAIL = 14
const SEPARATOR = '/'

/** Each folder of the path from the library root that holds it, else from the top, leading to that folder; none for the home folder. */
export function folderSegments(path: string, roots: readonly string[] = []): ContextSegment[] {
	const names = path.split(SEPARATOR).filter((name) => name !== '')
	const leading = path.startsWith(SEPARATOR) ? SEPARATOR : ''
	const segments: ContextSegment[] = names.map((name, index) => ({
		label: name,
		to: { kind: 'folder', path: leading + names.slice(0, index + 1).join(SEPARATOR) },
	}))
	const root = roots.filter((each) => path === each || path.startsWith(`${each}${SEPARATOR}`))
		.reduce<string | null>((longest, each) => (longest === null || each.length > longest.length ? each : longest), null)
	const above = root === null ? 0 : root.split(SEPARATOR).filter((name) => name !== '').length - 1
	return segments.slice(Math.max(above, 0))
}

/** The active filter's name, null while the filters are the view's defaults. */
export function cullFilterName(filters: Filters, defaultFlags: ReadonlySet<Flag>): CullFilterName | null {
	const count = activeFilterCount(filters, defaultFlags)
	if (count === 0) {
		return null
	}
	if (count === 1 && filters.rating !== null) {
		return { kind: 'rating', rating: filters.rating, comparison: filters.comparison }
	}
	if (count === 1 && filters.flags.size > 0 && !isDefaultFlags(filters.flags, defaultFlags)) {
		return { kind: 'flags', flags: FLAG_ORDER.filter((flag) => filters.flags.has(flag)) }
	}
	return { kind: 'count', count }
}

/** The line's segments: the levels, *Library* where there are none, and the active filter last. */
export function contextSegments(levels: readonly ContextSegment[], filter: ContextSegment | null, library: ContextSegment): ContextSegment[] {
	const path = levels.length === 0 ? [library] : [...levels]
	return filter === null ? path : [...path, filter]
}

/** Whether two lists name the same path: equal labels leading to equal levels, whatever the lists' identity. */
export function sameSegments(a: readonly ContextSegment[], b: readonly ContextSegment[]): boolean {
	return a.length === b.length && a.every((segment, index) => segment.label === b[index]!.label && sameTarget(segment.to, b[index]!.to))
}

/** Whether two targets lead to the same level; a target is a flat record of its kind and place. */
function sameTarget(a: ContextTarget | null, b: ContextTarget | null): boolean {
	if (a === null || b === null) {
		return a === b
	}
	const fields = Object.entries(a)
	const theirs = new Map<string, unknown>(Object.entries(b))
	return fields.length === theirs.size && fields.every(([field, value]) => theirs.get(field) === value)
}

/** The name cut in the middle: the tail, its last 14 characters or the longer half, always shows. */
export function cutMiddle(label: string): MiddleCut {
	const characters = Array.from(label)
	const kept = Math.min(KEPT_TAIL, Math.ceil(characters.length / 2))
	const split = characters.length - kept
	return { head: characters.slice(0, split).join(''), tail: characters.slice(split).join('') }
}
