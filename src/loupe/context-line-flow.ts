// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CullFilterName, LoupeContext } from '../logic/context-line.ts'
import type { Flag } from '../logic/decision.ts'
import type { RatingComparison } from '../logic/picture-filter.ts'

import { contextSegments, folderSegments } from '../logic/context-line.ts'
import { formatNumber, t } from '../shared/l10n.ts'

/** Where the photos of a folder cull come from. */
export interface CullContextInput {
	/** The open folder set's folders; one names the path, several read *Library*. */
	readonly paths: readonly string[]
	readonly roots: readonly string[]
	readonly filter: CullFilterName | null
	/** The open folder's *Mark done* state, null where the folder has none. */
	readonly done: 'open' | 'complete' | 'done' | null
	/** Over the search results: the query and the shown photo's folder. */
	readonly results: { readonly query: string, readonly folder: string } | null
}

const COMPARISON_SYMBOLS: Readonly<Record<RatingComparison, string>> = { 'at-least': '≥', 'at-most': '≤', exactly: '=' }

/** A flag's state in the glossary's words. */
export function flagWord(flag: Flag): string {
	switch (flag) {
		case 'picked':
			return t('honeycomb', 'Picked')
		case 'unflagged':
			return t('honeycomb', 'Unflagged')
		case 'rejected':
			return t('honeycomb', 'Rejected')
	}
}

/** The filter segment's words, e.g. *Filter: Rejected*. */
function filterLabel(filter: CullFilterName): string {
	switch (filter.kind) {
		case 'flags':
			return t('honeycomb', 'Filter: {names}', { names: filter.flags.map(flagWord).join(', ') })
		case 'rating':
			return t('honeycomb', 'Filter: {comparison} {rating}★', { comparison: COMPARISON_SYMBOLS[filter.comparison], rating: formatNumber(filter.rating) })
		case 'count':
			return t('honeycomb', 'Filters ({count})', { count: formatNumber(filter.count) })
	}
}

/** The line over a folder cull or the search results: the folder path, the filter last, the folder's state. */
export function cullContext(input: CullContextInput): LoupeContext {
	const library = { label: t('honeycomb', 'Library'), to: { kind: 'library' } } as const
	if (input.results !== null) {
		const results = { label: t('honeycomb', 'Results “{query}”', { query: input.results.query }), to: { kind: 'grid' } } as const
		return { segments: [results, ...folderSegments(input.results.folder, input.roots)], state: null }
	}
	const levels = input.paths.length === 1 ? folderSegments(input.paths[0]!, input.roots) : []
	const filter = input.filter === null ? null : { label: filterLabel(input.filter), to: { kind: 'grid' } } as const
	const state = input.done === null ? null : input.done === 'done' ? 'done' : 'open'
	return { segments: contextSegments(levels, filter, library), state }
}
