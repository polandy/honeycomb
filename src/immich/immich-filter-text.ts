// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichKind } from '../logic/immich-asset.ts'
import type { ImmichFilters, TimeOption } from '../logic/immich-filters.ts'
import type { RatingComparison } from '../logic/picture-filter.ts'

import { formatMonth, formatNumber, formatShortMonth, formatShortMonthName, t } from '../shared/l10n.ts'

/** The filters as the summary row names them: the time, then the other active filters (IMMICH-007.5). */
export interface FilterSummary {
	readonly time: string
	readonly others: readonly string[]
}

const COMPARISON_SYMBOLS: Readonly<Record<RatingComparison, string>> = { 'at-least': '≥', 'at-most': '≤', exactly: '=' }

/** A time option's chip: *Last 7 days*, the year, the month or *All phone uploads* (IMMICH-002.30). */
export function timeLabel(option: TimeOption): string {
	switch (option.kind) {
		case 'last-7-days':
			return t('honeycomb', 'Last 7 days')
		case 'all':
			return t('honeycomb', 'All phone uploads')
		case 'year':
			return String(option.year)
		case 'month':
			return formatMonth(option.year, option.month)
	}
}

/** A month chip of the month row, e.g. *Jul*. */
export function monthLabel(month: number): string {
	return formatShortMonthName(month)
}

/** The summary row's words: the time short, then the devices, kinds and rating. */
export function filterSummary(filters: ImmichFilters): FilterSummary {
	const rating = filters.rating === null ? [] : [`${COMPARISON_SYMBOLS[filters.comparison]} ${formatNumber(filters.rating)}★`]
	return {
		time: filters.time.kind === 'month' ? formatShortMonth(filters.time.year, filters.time.month) : timeLabel(filters.time),
		others: [...[...filters.devices].map(deviceLabel), ...[...filters.kinds].map(kindLabel), ...rating],
	}
}

/** A device chip: the camera model, or *No camera data*. */
export function deviceLabel(model: string | null): string {
	return model ?? t('honeycomb', 'No camera data')
}

const KIND_LABELS: Readonly<Record<ImmichKind, () => string>> = {
	photo: () => t('honeycomb', 'Photos'),
	live: () => t('honeycomb', 'Motion photos'),
	video: () => t('honeycomb', 'Videos'),
	screenshot: () => t('honeycomb', 'Screenshots'),
	messenger: () => t('honeycomb', 'Messenger images'),
}

/** A kind chip. */
export function kindLabel(kind: ImmichKind): string {
	return KIND_LABELS[kind]()
}
