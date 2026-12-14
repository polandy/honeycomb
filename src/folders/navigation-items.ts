// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { IconName } from '../components/AppIcon.vue'

import { generateUrl } from '@nextcloud/router'
import { pageTitle as selectionFoldersTitle } from '../selection-folders/selection-folders-text.ts'
import { t } from '../shared/l10n.ts'

/** The pages of their own next to the cull. */
export type Page = 'similarity' | 'statistics' | 'orphaned-sidecars' | 'duplicates' | 'selection-folders'

/** One navigation entry that opens a page of its own. */
export interface NavigationItem {
	readonly page: Page
	readonly name: string
	readonly icon: IconName
	readonly href: string
}

/** The URL of a page of its own. */
export function pageUrl(page: Page): string {
	return generateUrl(`/apps/honeycomb/${page}`)
}

/** The navigation entries of the pages of their own, in their order (STATS-001.40, XMP-009.13, DUPLICATES-004.1, SELFOLDERS-001.1). */
export function useNavigationItems(): readonly NavigationItem[] {
	return [
		{ page: 'similarity', name: t('honeycomb', 'Similarity'), icon: 'compare', href: pageUrl('similarity') },
		{ page: 'duplicates', name: t('honeycomb', 'Duplicates'), icon: 'duplicates', href: pageUrl('duplicates') },
		{ page: 'statistics', name: t('honeycomb', 'Statistics'), icon: 'chart', href: pageUrl('statistics') },
		{ page: 'orphaned-sidecars', name: t('honeycomb', 'Orphaned sidecars'), icon: 'trash', href: pageUrl('orphaned-sidecars') },
		{ page: 'selection-folders', name: selectionFoldersTitle(), icon: 'folders', href: pageUrl('selection-folders') },
	]
}
