// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ColourLabel, Flag } from './decision.ts'
import type { ImmichKind } from './immich-asset.ts'
import type { DecisionFilters, RatingComparison } from './picture-filter.ts'

import { DEFAULT_FILTERS } from './picture-filter.ts'

/** A choice of the time filter; `month` counts from 1. */
export type TimeOption
	= | { readonly kind: 'last-7-days' }
		| { readonly kind: 'year', readonly year: number }
		| { readonly kind: 'month', readonly year: number, readonly month: number }
		| { readonly kind: 'all' }

/** The calendar months are read in; injected so the browser's time zone stays out of the logic. */
export interface Calendar {
	readonly monthOf: (seconds: number) => { readonly year: number, readonly month: number }
	readonly monthStart: (year: number, month: number) => number
}

/** The Immich source's filter bar: time, device and kind, and the decision filters of GRID-002. */
export interface ImmichFilters extends DecisionFilters {
	readonly time: TimeOption
	/** Camera models; `null` stands for *No camera data*. */
	readonly devices: ReadonlySet<string | null>
	readonly kinds: ReadonlySet<ImmichKind>
}

/** A time range in Unix seconds, `takenBefore` exclusive, `null` open (ADR 0044). */
export interface TimeRange {
	readonly takenAfter: number | null
	readonly takenBefore: number | null
}

/** How a request compares a picture's stars with the chosen count. */
export type RatingOp = 'atLeast' | 'atMost' | 'exactly'

/** The `filters` of a listing or counts request (ADR 0044). */
export interface RequestFilters extends TimeRange {
	readonly devices: readonly (string | null)[]
	readonly kinds: readonly ImmichKind[]
	readonly flags: readonly Flag[]
	readonly rating: { readonly op: RatingOp, readonly value: number } | null
	readonly colourLabels: readonly ColourLabel[]
}

/** A time option and its count, `null` until the counts arrive. */
export interface CountedTimeOption {
	readonly option: TimeOption
	readonly count: number | null
}

const MS_PER_SECOND = 1000
const DAY_SECONDS = 86400
const RECENT_DAYS = 7
const MONTHS_PER_YEAR = 12
/** The years counted back from the current one, so the counts request stays under its 50 periods (IMMICH-007). */
export const COUNTED_YEARS = 30

/** The rating op a request sends for each comparison of the grid. */
export const REQUEST_RATING_OPS: Readonly<Record<RatingComparison, RatingOp>> = { 'at-least': 'atLeast', 'at-most': 'atMost', exactly: 'exactly' }

/** The browser's local calendar. */
export const browserCalendar: Calendar = {
	monthOf: (seconds) => {
		const date = new Date(seconds * MS_PER_SECOND)
		return { year: date.getFullYear(), month: date.getMonth() + 1 }
	},
	monthStart: (year, month) => new Date(year, month - 1, 1).getTime() / MS_PER_SECOND,
}

/** The current month, every device and kind, and the default decision filters. */
export function defaultImmichFilters(now: number, calendar: Calendar): ImmichFilters {
	const { flags, rating, comparison, colourLabels } = DEFAULT_FILTERS
	return { time: { kind: 'month', ...calendar.monthOf(now) }, devices: new Set(), kinds: new Set(), flags, rating, comparison, colourLabels }
}

/** An album's defaults: the library's over the whole time, so an album of older assets is not empty (IMMICH-005.24). */
export function defaultAlbumFilters(now: number, calendar: Calendar): ImmichFilters {
	return { ...defaultImmichFilters(now, calendar), time: { kind: 'all' } }
}

/** *Last 7 days*, the counted years newest first, the chosen year's twelve months and *All phone uploads* (IMMICH-002.26). */
export function timeOptions(now: number, calendar: Calendar, chosen: TimeOption): TimeOption[] {
	const current = calendar.monthOf(now).year
	const years = Array.from({ length: COUNTED_YEARS }, (_, back): TimeOption => ({ kind: 'year', year: current - back }))
	const year = chosenYear(chosen, now, calendar)
	const months = year === null ? [] : Array.from({ length: MONTHS_PER_YEAR }, (_, index): TimeOption => ({ kind: 'month', year, month: index + 1 }))
	return [{ kind: 'last-7-days' }, ...years, ...months, { kind: 'all' }]
}

/** The year of a chosen year or month within the counted years, `null` for any other choice. */
export function chosenYear(option: TimeOption, now: number, calendar: Calendar): number | null {
	if (option.kind !== 'year' && option.kind !== 'month') {
		return null
	}
	const current = calendar.monthOf(now).year
	return option.year <= current && option.year > current - COUNTED_YEARS ? option.year : null
}

/** The time range a time option stands for. */
export function timeRange(option: TimeOption, now: number, calendar: Calendar): TimeRange {
	if (option.kind === 'all') {
		return { takenAfter: null, takenBefore: null }
	}
	if (option.kind === 'last-7-days') {
		return { takenAfter: Math.floor(now) - RECENT_DAYS * DAY_SECONDS, takenBefore: null }
	}
	if (option.kind === 'year') {
		return { takenAfter: calendar.monthStart(option.year, 1), takenBefore: calendar.monthStart(option.year + 1, 1) }
	}
	const next = shiftMonth(option.year, option.month, 1)
	return { takenAfter: calendar.monthStart(option.year, option.month), takenBefore: calendar.monthStart(next.year, next.month) }
}

/** The filters as a request sends them. */
export function requestFilters(filters: ImmichFilters, now: number, calendar: Calendar): RequestFilters {
	return {
		...timeRange(filters.time, now, calendar),
		devices: [...filters.devices],
		kinds: [...filters.kinds],
		flags: [...filters.flags],
		rating: filters.rating === null ? null : { op: REQUEST_RATING_OPS[filters.comparison], value: filters.rating },
		colourLabels: [...filters.colourLabels],
	}
}

/** The counts request: the filters and every time option's range. */
export function countsRequest(filters: ImmichFilters, options: readonly TimeOption[], now: number, calendar: Calendar): { filters: RequestFilters, periods: TimeRange[] } {
	return { filters: requestFilters(filters, now, calendar), periods: options.map((option) => timeRange(option, now, calendar)) }
}

/** Whether two time options are the same choice. */
export function sameTimeOption(a: TimeOption, b: TimeOption): boolean {
	if (a.kind === 'month' && b.kind === 'month') {
		return a.year === b.year && a.month === b.month
	}
	if (a.kind === 'year' && b.kind === 'year') {
		return a.year === b.year
	}
	return a.kind === b.kind
}

/** The month `by` months from the given one. */
function shiftMonth(year: number, month: number, by: number): { year: number, month: number } {
	const index = year * MONTHS_PER_YEAR + (month - 1) + by
	return { year: Math.floor(index / MONTHS_PER_YEAR), month: (index % MONTHS_PER_YEAR) + 1 }
}
