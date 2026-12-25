// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'

import { BROWSE_VIEW } from '../logic/browse-preset.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The Browse toolbar's count line: "10 photos · 7 decided", with " · 4 shown" while the filters hide photos, "4+ shown" while it covers only the listed sections (BROWSE-002.4, .5, BROWSE-005.7). */
export function countLineText(total: number, decided: number, shown: number | null, partial = false, label: string | null = formatNumber(decided)): string {
	const photos = n('honeycomb', '{count} photo', '{count} photos', total, { count: formatNumber(total) })
	const count = label === null ? photos : `${photos} · ${t('honeycomb', '{count} decided', { count: label })}`
	if (shown === null) {
		return count
	}
	return `${count} · ${partial ? t('honeycomb', '{count}+ shown', { count: formatNumber(shown) }) : t('honeycomb', '{count} shown', { count: formatNumber(shown) })}`
}

/** The notice above the grid of a subtree listed by section (BROWSE-005.1). */
export function subtreeNoticeText(photos: number): string {
	return n('honeycomb', '{count} photo in this subtree: each folder lists when you scroll to it.', '{count} photos in this subtree: each folder lists when you scroll to it.', photos, { count: formatNumber(photos) })
}

/** The navigation entry's name, and the mode label's word. */
export function viewEntryName(view: PageView): string {
	return view === BROWSE_VIEW ? t('honeycomb', 'Browse') : t('honeycomb', 'Cull')
}

/** The navigation entry's tooltip, with the key that toggles (BROWSE-002). */
export function viewEntryTitle(view: PageView): string {
	return view === BROWSE_VIEW ? t('honeycomb', 'Browse view (V)') : t('honeycomb', 'Cull view (V)')
}

/** The second word of the entry that switches the open folder set (BROWSE-002.16). */
export function switchHereText(): string {
	return t('honeycomb', 'switch here')
}

/** The progress after the mode label's word in Cull (BROWSE-002.18). */
export function modeProgressText(decided: number, total: number): string {
	return `· ${formatNumber(decided)}/${formatNumber(total)}`
}

/** The mode label's bubble: the view, in *Cull* with how many photos are decided (BROWSE-002.18). */
export function modeHintText(view: PageView, progress: { readonly decided: number, readonly total: number } | null): string {
	if (view === BROWSE_VIEW) {
		return t('honeycomb', 'Browse view')
	}
	return progress === null
		? t('honeycomb', 'Cull view')
		: t('honeycomb', 'Cull view · {decided} of {total} decided', { decided: formatNumber(progress.decided), total: formatNumber(progress.total) }, undefined, PLAIN_TEXT)
}

/** The toast of *Cull* without a cull to open (BROWSE-002.14). */
export function chooseFolderToCullText(): string {
	return t('honeycomb', 'Choose a folder to cull')
}

/** The toast after a switch to the view (BROWSE-002.2). */
export function viewSwitchedText(view: PageView): string {
	return view === BROWSE_VIEW
		? t('honeycomb', 'Browse view: every photo, stays on the photo')
		: t('honeycomb', 'Cull view: rejected hidden, goes to the next undecided photo, progress')
}

/** The loupe's ⋯ menu entry that switches to the other view (BROWSE-002). */
export function switchViewLabel(view: PageView): string {
	return view === BROWSE_VIEW ? t('honeycomb', 'Switch to Cull view') : t('honeycomb', 'Switch to Browse view')
}

/** The toast of a vertical swipe in Browse (BROWSE-002.11, LOUPE-002.20). */
export function swipeInBrowseText(): string {
	return t('honeycomb', 'Swipe up/down decides only in the Cull view. Use the buttons below.')
}
