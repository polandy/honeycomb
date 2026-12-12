// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichKind } from './immich-asset.ts'
import type { ImmichCounts } from './immich-counts.ts'
import type { Calendar, CountedTimeOption, ImmichFilters, TimeOption } from './immich-filters.ts'

import { IMMICH_KINDS } from './immich-asset.ts'
import { chosenYear, defaultImmichFilters, sameTimeOption } from './immich-filters.ts'
import { DEFAULT_FILTERS } from './picture-filter.ts'

/** One chip of a filter group and its count, `null` until the counts arrive. */
export interface FilterChoice<T> {
	readonly value: T
	readonly count: number | null
}

/** The time group (IMMICH-007): the year row, the chosen year, and its whole and twelve months, none without a year. */
export interface TimeChoices {
	readonly row: readonly CountedTimeOption[]
	readonly year: number | null
	readonly months: readonly CountedTimeOption[]
}

/** What the last counts answer had, so the chips stay in place while counting again. */
export interface KnownOptions {
	readonly devices: readonly (string | null)[]
	/** The years with uploads, newest first. */
	readonly years: readonly number[]
}

/** Nothing known before the first counts answer. */
export const NOTHING_KNOWN: KnownOptions = { devices: [], years: [] }

/** The chips the Immich filter bar shows (IMMICH-002.30). */
export interface ImmichFilterChoices {
	readonly time: TimeChoices
	readonly devices: readonly FilterChoice<string | null>[]
	readonly kinds: readonly FilterChoice<ImmichKind>[]
}

/** The device chips: the counted models, or the known ones while counting, and every chosen one. */
export function deviceChoices(counts: ImmichCounts | null, known: readonly (string | null)[], chosen: ReadonlySet<string | null>): FilterChoice<string | null>[] {
	const listed: FilterChoice<string | null>[] = counts === null
		? known.map((value) => ({ value, count: null }))
		: counts.devices.map(({ model, count }) => ({ value: model, count }))
	const missing = [...chosen].filter((value) => !listed.some((choice) => choice.value === value))
	return [...listed, ...missing.map((value) => ({ value, count: counts === null ? null : 0 }))]
}

/** The kind chips with their counts. */
export function kindChoices(counts: ImmichCounts | null): FilterChoice<ImmichKind>[] {
	return IMMICH_KINDS.map((value) => ({ value, count: counts?.kinds[value] ?? null }))
}

/** The year row (a year counted 0 only while chosen or current) and the chosen year's month row; while counting the known years. */
export function timeChoices(options: readonly TimeOption[], counts: readonly number[] | null, chosen: TimeOption, knownYears: readonly number[], now: number, calendar: Calendar): TimeChoices {
	const year = chosenYear(chosen, now, calendar)
	const current = calendar.monthOf(now).year
	const counted = options.map((option, index) => ({ option, count: counts?.[index] ?? null }))
	const shownYear = (value: number, count: number | null) => value === year || value === current || (counts === null ? knownYears.includes(value) : count !== 0)
	return {
		row: counted.filter(({ option, count }) => option.kind === 'last-7-days' || option.kind === 'all' || (option.kind === 'year' && shownYear(option.year, count))),
		year,
		months: year === null ? [] : counted.filter(({ option }) => (option.kind === 'month' || option.kind === 'year') && option.year === year),
	}
}

/** The device models and the years with uploads of a counts answer. */
export function knownOptions(counts: ImmichCounts, options: readonly TimeOption[]): KnownOptions {
	return {
		devices: counts.devices.map(({ model }) => model),
		years: options.flatMap((option, index) => option.kind === 'year' && (counts.periods[index] ?? 0) > 0 ? [option.year] : []),
	}
}

/** Every chip of the time, device and kind groups. */
export function filterChoices(filters: ImmichFilters, counts: ImmichCounts | null, options: readonly TimeOption[], known: KnownOptions, now: number, calendar: Calendar): ImmichFilterChoices {
	return {
		time: timeChoices(options, counts?.periods ?? null, filters.time, known.years, now, calendar),
		devices: deviceChoices(counts, known.devices, filters.devices),
		kinds: kindChoices(counts),
	}
}

/** How many filters differ from their default; the comparison counts only with a rating chosen. */
export function changedImmichFilters(filters: ImmichFilters, now: number, calendar: Calendar, defaults = defaultImmichFilters(now, calendar)): number {
	return [
		!sameTimeOption(filters.time, defaults.time),
		filters.devices.size > 0,
		filters.kinds.size > 0,
		!sameSet(filters.flags, DEFAULT_FILTERS.flags),
		filters.rating !== null,
		filters.colourLabels.size > 0,
	].filter(Boolean).length
}

/** Whether every filter is at its default. */
export function isDefaultImmichFilters(filters: ImmichFilters, now: number, calendar: Calendar): boolean {
	return changedImmichFilters(filters, now, calendar) === 0
}

/** Whether both sets hold the same values. */
function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
	return a.size === b.size && [...a].every((value) => b.has(value))
}
