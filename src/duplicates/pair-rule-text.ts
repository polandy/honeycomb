// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MergeTotals, PairRulePreview } from '../logic/pair-rule.ts'

import { n, t } from '../shared/l10n.ts'

/** Between the figures of a preview. */
const FIGURE_SEPARATOR = ' · '

/** A folder's own name, the last segment of its path. */
export function folderName(path: string): string {
	return path.split('/').pop() ?? path
}

/** "Keep the copies in Backup". */
export function keepText(path: string): string {
	return t('honeycomb', 'Keep the copies in {folder}', { folder: folderName(path) })
}

/** "398 follow the rule · 10 decide · 4 check". */
export function previewFiguresText(preview: PairRulePreview): string {
	return [
		t('honeycomb', '{count} follow the rule', { count: preview.follow }),
		t('honeycomb', '{count} decide', { count: preview.decide }),
		t('honeycomb', '{count} check', { count: preview.check }),
	].join(FIGURE_SEPARATOR)
}

/** Why groups still need a decision under a rule. */
export function decideCauseText(): string {
	return t('honeycomb', 'Needs a decision: flags disagree, burst frames or nothing tells the copies apart.')
}

/** Why groups need a check under a rule. */
export function checkCauseText(): string {
	return t('honeycomb', 'Check: the other copy is larger or has a RAW, has no capture time, or the keeper lies in another folder.')
}

/** Said below the merge totals: the preview reads no file, so they can differ from the merge (DUPLICATES-007.17). */
export function incompleteCountsText(): string {
	return t('honeycomb', 'These counts can be incomplete or wrong: they hold only what honeycomb has read so far. Before anything moves, the confirmation reads the files.')
}

/** "The merge writes into the keepers: 37 ratings, 12 tag sets." or "…: nothing." */
export function mergeTotalsText(merge: MergeTotals): string {
	const parts = [
		merge.ratings > 0 ? n('honeycomb', '{count} rating', '{count} ratings', merge.ratings, { count: merge.ratings }) : '',
		merge.tagSets > 0 ? n('honeycomb', '{count} tag set', '{count} tag sets', merge.tagSets, { count: merge.tagSets }) : '',
		merge.flags > 0 ? n('honeycomb', '{count} flag', '{count} flags', merge.flags, { count: merge.flags }) : '',
		merge.labels > 0 ? n('honeycomb', '{count} colour label', '{count} colour labels', merge.labels, { count: merge.labels }) : '',
		merge.keepRaw > 0 ? t('honeycomb', '{count} Keep RAW', { count: merge.keepRaw }) : '',
	].filter((part) => part !== '')
	return parts.length === 0
		? t('honeycomb', 'The merge writes into the keepers: nothing.')
		: t('honeycomb', 'The merge writes into the keepers: {list}.', { list: parts.join(', ') })
}
