// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { formatNumber, t } from '../shared/l10n.ts'

/** The name of *Compare series* with its count, the same in the toolbar and the ⋯ menu (GRID-001.17). */
export function compareSeriesLabel(series: number): string {
	return series > 0
		? t('honeycomb', 'Compare series: {count}', { count: formatNumber(series) })
		: t('honeycomb', 'Compare series')
}
