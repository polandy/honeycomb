// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MarkerState } from '../logic/file-marker.ts'
import type { FileKind } from '../logic/pair-badge.ts'

import { MARKER_STATES } from '../logic/file-marker.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The file kind in words with its real extensions: "JPG+CR3 pair" or "NEF only" (GRID-001.4). */
export function fileKindWords(kind: FileKind): string {
	return kind.kind === 'pair'
		? t('honeycomb', '{extensions} pair', { extensions: kind.extensions }, undefined, PLAIN_TEXT)
		: t('honeycomb', '{extension} only', { extension: kind.extensions }, undefined, PLAIN_TEXT)
}

/** What the marker's bubble says of a state: its title and its sentence (GRID-001.37). */
export interface MarkerWords {
	readonly title: string
	readonly sentence: string
}

/** One row of the bubble's legend. */
export interface LegendRow {
	readonly state: MarkerState
	readonly title: string
	/** The mark as it reads on the chip. */
	readonly mark: string
	readonly current: boolean
}

const WORDS: Readonly<Record<MarkerState, () => MarkerWords>> = {
	pair: () => ({ title: t('honeycomb', 'JPEG + RAW pair'), sentence: t('honeycomb', 'Both files stay together; delete and move act on the pair.') }),
	keep: () => ({ title: t('honeycomb', 'Keep RAW'), sentence: t('honeycomb', 'Remove RAWs skips this RAW.') }),
	jpg: () => ({ title: t('honeycomb', 'JPEG only'), sentence: t('honeycomb', 'No RAW with this name; Keep RAW does not apply.') }),
	raw: () => ({ title: t('honeycomb', 'RAW only'), sentence: t('honeycomb', 'No JPEG with this name; the preview comes from the RAW.') }),
	queue: () => ({ title: t('honeycomb', 'RAW will be removed'), sentence: t('honeycomb', 'Remove RAWs moves this RAW to the trash bin.') }),
}

/** The marks of the legend, as the chip draws them; the same in every language. */
const MARKS: Readonly<Record<MarkerState, string>> = { pair: 'RAW JPG', keep: 'RAW ✓ JPG', jpg: 'JPG only', raw: 'RAW only', queue: 'RAW ✗' }

/** The bubble's title and sentence for a marker state. */
export function markerWords(state: MarkerState): MarkerWords {
	return WORDS[state]()
}

/** The legend of all states, `state` marked as the current one. */
export function markerLegend(state: MarkerState): LegendRow[] {
	return MARKER_STATES.map((each) => ({ state: each, title: markerWords(each).title, mark: MARKS[each], current: each === state }))
}
