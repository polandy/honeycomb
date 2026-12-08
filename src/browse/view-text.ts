// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'

import { formatNumber, n, t } from '../shared/l10n.ts'

/** The Browse toolbar's count line: "10 photos · 7 decided", with " · 4 shown" while the filters hide photos, "4+ shown" while it covers only the listed sections (BROWSE-002.4, .5, BROWSE-005.7). */
export function countLineText(total: number, decided: number, shown: number | null, partial = false): string {
	const count = `${n('honeycomb', '{count} photo', '{count} photos', total, { count: formatNumber(total) })} · ${t('honeycomb', '{count} decided', { count: formatNumber(decided) })}`
	if (shown === null) {
		return count
	}
	return `${count} · ${partial ? t('honeycomb', '{count}+ shown', { count: formatNumber(shown) }) : t('honeycomb', '{count} shown', { count: formatNumber(shown) })}`
}

/** The notice above the grid of a subtree listed by section (BROWSE-005.1). */
export function subtreeNoticeText(photos: number): string {
	return n('honeycomb', '{count} photo in this subtree: each folder lists when you scroll to it.', '{count} photos in this subtree: each folder lists when you scroll to it.', photos, { count: formatNumber(photos) })
}

/** The tooltip of a view's segment in the view switch (BROWSE-002). */
export function viewTip(view: PageView): string {
	return view === 'browse'
		? t('honeycomb', 'Every photo, stays on the photo')
		: t('honeycomb', 'Rejected hidden, goes to the next undecided photo, progress')
}

/** The toast after a switch to the view (BROWSE-002.2). */
export function viewSwitchedText(view: PageView): string {
	return view === 'browse'
		? t('honeycomb', 'Browse view: every photo, stays on the photo')
		: t('honeycomb', 'Cull view: rejected hidden, goes to the next undecided photo, progress')
}

/** The phone's ⋯ menu entry that switches to the other view (BROWSE-002). */
export function switchViewLabel(view: PageView): string {
	return view === 'browse' ? t('honeycomb', 'Switch to Cull view') : t('honeycomb', 'Switch to Browse view')
}

/** The toast of a vertical swipe in Browse (BROWSE-002.11, LOUPE-002.20). */
export function swipeInBrowseText(): string {
	return t('honeycomb', 'Swipe up/down decides only in the Cull view. Use the buttons below.')
}
