// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderEnd } from '../browse/browse-tree-flow.ts'
import type { Attention, EndFacts, SeriesFigures } from '../logic/end-summary.ts'

import { FOLDER_TREE_READ } from '../browse/browse-tree-flow.ts'
import { ATTENTION } from '../logic/end-summary.ts'
import { formatCaptureDate, formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** Between the parts of a line. */
const SEPARATOR = ' · '
/** The marks before a line: done or clear, a failure, a warning. */
export const MARK = { clear: '✓', error: '!', warning: '▲', previous: '‹', next: '›' } as const

/** What the end says when folders follow but every one is done (BROWSE-003.27). */
export function noOpenFolderText(): string {
	return t('honeycomb', 'No open folder is left.')
}

/** What the end says when the folder tree could not be read, so no neighbour is known (BROWSE-003.30). */
function foldersUnreadText(): string {
	return t('honeycomb', 'The folders could not be read.')
}

/** What the line under the title says of what follows; null with a next folder or while that is not known yet. */
export function restText(end: Pick<FolderEnd, 'next' | 'restDone' | 'unread'>): string | null {
	if (end.unread !== undefined) {
		return end.unread === FOLDER_TREE_READ.FAILED ? foldersUnreadText() : null
	}
	if (end.next !== null) {
		return null
	}
	return end.restDone ? noOpenFolderText() : t('honeycomb', 'End of the library.')
}

/** The mark of the attention line's first point, the check without one. */
export function attentionMark(point: Attention | null): string {
	return point === null ? MARK.clear : point.kind === ATTENTION.NOT_SAVED ? MARK.error : MARK.warning
}

/** "41 RAW stay of 50", or null for a folder without RAW (BROWSE-003.21). */
export function rawStayText(raw: EndFacts['raw']): string | null {
	return raw.total === 0 ? null : t('honeycomb', '{stay} RAW stay of {total}', { stay: formatNumber(raw.stay), total: formatNumber(raw.total) }, undefined, PLAIN_TEXT)
}

/** "1.6 GB → 1.3 GB", or "deleting 64 of 180…" while the background delete runs on the folder (BROWSE-003.21). */
export function sizeText(facts: EndFacts): string {
	const { deleting, bytes } = facts
	return deleting === null
		? `${formatFileSize(bytes.now)} → ${formatFileSize(bytes.after)}`
		: t('honeycomb', 'deleting {done} of {total}…', { done: formatNumber(deleting.done), total: formatNumber(deleting.total) }, undefined, PLAIN_TEXT)
}

/** The attention line's words for one open point (BROWSE-003.22). */
export function attentionText(point: Attention): string {
	switch (point.kind) {
		case ATTENTION.NOT_SAVED:
			return t('honeycomb', 'Last change not saved')
		case ATTENTION.SAVING:
			return n('honeycomb', 'Saving {count} change…', 'Saving {count} changes…', point.count, { count: formatNumber(point.count) }, PLAIN_TEXT)
		case ATTENTION.SERIES:
			return n('honeycomb', '{count} series not done', '{count} series not done', point.count, { count: formatNumber(point.count) }, PLAIN_TEXT)
		case ATTENTION.NOT_SHOWN:
			return n('honeycomb', '{count} photo not shown yet', '{count} photos not shown yet', point.count, { count: formatNumber(point.count) }, PLAIN_TEXT)
	}
}

/** The check line with nothing open: "All 120 photos shown · all saved"; shorter while the series are read, so it fits a phone. */
export function allClearText(count: number, checkingSeries = false): string {
	if (checkingSeries) {
		return [t('honeycomb', 'All saved'), t('honeycomb', 'checking series…')].join(SEPARATOR)
	}
	return n('honeycomb', 'All {count} photo shown · all saved', 'All {count} photos shown · all saved', count, { count: formatNumber(count) }, PLAIN_TEXT)
}

/** *Details*' series line: "4 · 1 done", or "…" while the status is read (BROWSE-003.33). */
export function seriesText(series: SeriesFigures | null): string {
	return series === null ? '…' : [formatNumber(series.total), n('honeycomb', '{count} done', '{count} done', series.done, { count: formatNumber(series.done) }, PLAIN_TEXT)].join(SEPARATOR)
}

/** *Details*' photo line: "5 · 3 RAW+JPEG · 1 RAW only · 1 JPEG only", the kinds without a photo left out (BROWSE-003.26). */
export function kindsText(count: number, kinds: EndFacts['kinds']): string {
	const parts = [
		formatNumber(count),
		kinds.pairs > 0 ? t('honeycomb', '{count} RAW+JPEG', { count: formatNumber(kinds.pairs) }, undefined, PLAIN_TEXT) : '',
		kinds.rawOnly > 0 ? t('honeycomb', '{count} RAW only', { count: formatNumber(kinds.rawOnly) }, undefined, PLAIN_TEXT) : '',
		kinds.renderedOnly > 0 ? t('honeycomb', '{count} JPEG only', { count: formatNumber(kinds.renderedOnly) }, undefined, PLAIN_TEXT) : '',
	]
	return parts.filter((part) => part !== '').join(SEPARATOR)
}

/** *Details*' capture range, one date where the photos share a day, a dash without a capture time. */
export function takenText(taken: EndFacts['taken']): string {
	if (taken === null) {
		return '–'
	}
	const [from, to] = [formatCaptureDate(taken.from), formatCaptureDate(taken.to)]
	return from === to ? from : `${from} – ${to}`
}

/** The parent of a folder's path, as the line above the card's title shows it. */
export function parentPath(path: string): string {
	const trimmed = path.replace(/^\/+|\/+$/g, '')
	return trimmed.includes('/') ? trimmed.slice(0, trimmed.lastIndexOf('/')) : ''
}
