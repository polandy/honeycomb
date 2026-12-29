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

/** What the counts answers had, so the chips stay in place while counting again. */
export interface KnownOptions {
	/** Every model listed since the connection or album opened. */
	readonly devices: readonly (string | null)[]
	/** The years with uploads, newest first. */
	readonly years: readonly number[]
	/** The kinds not classified yet. */
	readonly unavailable: readonly ImmichKind[]
}

/** Nothing known before the first counts answer. */
export const NOTHING_KNOWN: KnownOptions = { devices: [], years: [], unavailable: [] }

/** A kind chip; an unavailable one cannot be chosen until the first classification has finished (IMMICH-006.8). */
export interface KindChoice extends FilterChoice<ImmichKind> {
	readonly available: boolean
}

/** The chips the Immich filter bar shows (IMMICH-002.30). */
export interface ImmichFilterChoices {
	readonly time: TimeChoices
	readonly devices: readonly FilterChoice<string | null>[]
	readonly kinds: readonly KindChoice[]
}

/** The device chips: the known models, the counted and the chosen ones, a model the counts do not list counted 0, so no chip goes while filtering. */
export function deviceChoices(counts: ImmichCounts | null, known: readonly (string | null)[], chosen: ReadonlySet<string | null>): FilterChoice<string | null>[] {
	const counted = new Map(counts?.devices.map(({ model, count }) => [model, count]))
	return mergedDevices([...known, ...counted.keys(), ...chosen]).map((value) => ({ value, count: counts === null ? null : counted.get(value) ?? 0 }))
}

/** The models once each in their first order, *No camera data* last. */
function mergedDevices(models: readonly (string | null)[]): (string | null)[] {
	const named = [...new Set(models)].filter((model) => model !== null)
	return models.includes(null) ? [...named, null] : named
}

/** The kinds a counts answer has no number for. */
function unavailableKinds(counts: ImmichCounts): ImmichKind[] {
	return IMMICH_KINDS.filter((kind) => (counts.kinds[kind] ?? null) === null)
}

/** The kind chips with their counts; while counting, those known to be unavailable stay so. */
export function kindChoices(counts: ImmichCounts | null, known: readonly ImmichKind[]): KindChoice[] {
	const unavailable = counts === null ? known : unavailableKinds(counts)
	return IMMICH_KINDS.map((value) => ({ value, count: counts?.kinds[value] ?? null, available: !unavailable.includes(value) }))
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

/** What is known after a counts answer: its device models beside those known before, its years with uploads and its unavailable kinds. */
export function knownOptions(counts: ImmichCounts, options: readonly TimeOption[], before: readonly (string | null)[]): KnownOptions {
	return {
		devices: mergedDevices([...before, ...counts.devices.map(({ model }) => model)]),
		years: options.flatMap((option, index) => option.kind === 'year' && (counts.periods[index] ?? 0) > 0 ? [option.year] : []),
		unavailable: unavailableKinds(counts),
	}
}

/** Every chip of the time, device and kind groups. */
export function filterChoices(filters: ImmichFilters, counts: ImmichCounts | null, options: readonly TimeOption[], known: KnownOptions, now: number, calendar: Calendar): ImmichFilterChoices {
	return {
		time: timeChoices(options, counts?.periods ?? null, filters.time, known.years, now, calendar),
		devices: deviceChoices(counts, known.devices, filters.devices),
		kinds: kindChoices(counts, known.unavailable),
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
