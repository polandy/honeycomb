// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ColourLabel, Decision, Flag } from './decision.ts'
import type { SourceEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { Tag } from './tag.ts'

import { FLAGS } from './decision.ts'
import { pictureShakeRisk } from './shake-risk.ts'
import { hasEveryTag } from './tag.ts'

/** How the rating filter compares a picture's stars with the chosen count (Q8). */
export type RatingComparison = 'at-least' | 'at-most' | 'exactly'

/** Whether a picture is a pair or a single of one kind. */
export type PairingKind = 'pair' | 'rendered-only' | 'raw-only'

/** The chips of the Keep RAW group. */
export type KeepRawChip = 'marked' | 'not-marked'

/** The chips of the Hints group (SERIES-009.5). */
export type HintChip = 'shake-risk'

/** The filter of the photos with an edit and its one chip (EDIT-007.4). */
export const EDITED = 'edited'

/** Why the filtered view is empty, for its empty state. */
export type EmptyReason = 'no-pictures' | 'none-left' | 'no-match'

/** The filter bar's choices; an empty chip set filters nothing (Q9). */
export interface Filters {
	readonly rating: number | null
	readonly comparison: RatingComparison
	readonly colourLabels: ReadonlySet<ColourLabel>
	readonly flags: ReadonlySet<Flag>
	readonly pairings: ReadonlySet<PairingKind>
	readonly keepRaw: ReadonlySet<KeepRawChip>
	readonly folders: ReadonlySet<string>
	/** A picture needs every one of them (TAGS-004). */
	readonly tags: ReadonlySet<Tag>
	/** A picture needs to show one of them (SERIES-009.5). */
	readonly hints: ReadonlySet<HintChip>
	/** With the chip a picture needs an edit (EDIT-007.4). */
	readonly edited: ReadonlySet<typeof EDITED>
}

/** The filter groups a decision alone answers: rating, colour label and flag. */
export type DecisionFilters = Pick<Filters, 'rating' | 'comparison' | 'colourLabels' | 'flags'>

/** Picked and unflagged, no other filter, the comparison at least. */
export const DEFAULT_FILTERS: Filters = {
	rating: null,
	comparison: 'at-least',
	colourLabels: new Set(),
	flags: new Set(['picked', 'unflagged']),
	pairings: new Set(),
	keepRaw: new Set(),
	folders: new Set(),
	tags: new Set(),
	hints: new Set(),
	edited: new Set(),
}

const NEXT_COMPARISON: Record<RatingComparison, RatingComparison> = { 'at-least': 'at-most', 'at-most': 'exactly', exactly: 'at-least' }

const COMPARE_RATING: Record<RatingComparison, (stars: number, rating: number) => boolean> = {
	'at-least': (stars, rating) => stars >= rating,
	'at-most': (stars, rating) => stars <= rating,
	exactly: (stars, rating) => stars === rating,
}

/** The comparison a tap on the comparison button switches to. */
export function nextComparison(comparison: RatingComparison): RatingComparison {
	return NEXT_COMPARISON[comparison]
}

/** Whether the picture is a pair, JPEG only or RAW only. */
export function pairingKind(picture: Picture<unknown>): PairingKind {
	if (picture.raw === null) {
		return 'rendered-only'
	}
	return picture.rendered === null ? 'raw-only' : 'pair'
}

type IsEdited = (picture: Picture<SourceEntry>) => boolean
const NEVER_EDITED: IsEdited = () => false

/** Whether a picture with this decision and these tags passes every active filter group; `isEdited` is asked only for the *Edited* filter. */
export function matchesFilters(picture: Picture<SourceEntry>, decision: Decision, tags: readonly Tag[], filters: Filters, isEdited = NEVER_EDITED): boolean {
	return matchesDecision(decision, filters)
		&& chosen(filters.pairings, pairingKind(picture))
		&& chosen(filters.keepRaw, decision.keepRaw ? 'marked' : 'not-marked')
		&& chosen(filters.folders, picture.folder)
		&& hasEveryTag(tags, filters.tags)
		&& (filters.hints.size === 0 || (filters.hints.has('shake-risk') && pictureShakeRisk(picture) !== null))
		&& (filters.edited.size === 0 || isEdited(picture))
}

/** Whether a decision passes the rating, colour label and flag filters. */
export function matchesDecision(decision: Decision, filters: DecisionFilters): boolean {
	return (filters.rating === null || COMPARE_RATING[filters.comparison](decision.rating, filters.rating))
		&& (filters.colourLabels.size === 0 || (decision.colourLabel !== null && filters.colourLabels.has(decision.colourLabel)))
		&& chosen(filters.flags, decision.flag)
}

/** The pictures that pass the filters, in their given order, asking each decision once; a `kept` picture passes as if *Rejected* were pressed. */
export function filterPictures<P extends Picture<SourceEntry>>(pictures: readonly P[], decisionOf: (picture: P) => Decision, tagsOf: (picture: P) => readonly Tag[], filters: Filters, kept: (picture: P, decision: Decision) => boolean = () => false, isEdited = NEVER_EDITED): P[] {
	const withRejected = { ...filters, flags: new Set<Flag>([...filters.flags, 'rejected']) }
	return pictures.filter((picture) => {
		const decision = decisionOf(picture)
		return matchesFilters(picture, decision, tagsOf(picture), kept(picture, decision) ? withRejected : filters, isEdited)
	})
}

/** Whether the filters look at a picture's decision: a rating, a colour label, Keep RAW or a choice of flags short of all. */
export function filtersByDecision(filters: Filters): boolean {
	const someFlags = filters.flags.size > 0 && !FLAGS.every((flag) => filters.flags.has(flag))
	return filters.rating !== null || filters.colourLabels.size > 0 || filters.keepRaw.size > 0 || someFlags
}

/** The "x of y decided" progress over the given pictures. */
export function progress<P>(pictures: readonly P[], decidedOf: (picture: P) => boolean): { decided: number, total: number } {
	return { decided: pictures.filter(decidedOf).length, total: pictures.length }
}

/** How many of the pictures have each flag. */
export function flagCounts<P>(pictures: readonly P[], decisionOf: (picture: P) => Decision): Record<Flag, number> {
	const counts: Record<Flag, number> = { picked: 0, unflagged: 0, rejected: 0 }
	for (const picture of pictures) {
		counts[decisionOf(picture).flag]++
	}
	return counts
}

/** How many filter groups have a choice, each chosen tag counting as one; the flag filter has one when it is not the view's default. */
export function activeFilterCount(filters: Filters, defaultFlags: ReadonlySet<Flag> = DEFAULT_FILTERS.flags): number {
	const sets = [filters.colourLabels, filters.pairings, filters.keepRaw, filters.folders, filters.hints, filters.edited]
	return Number(filters.rating !== null) + Number(!isDefaultFlags(filters.flags, defaultFlags)) + sets.filter((chips) => chips.size > 0).length + filters.tags.size
}

/** A copy of the chips with the chip switched. */
export function toggleChip<T>(chips: ReadonlySet<T>, chip: T): ReadonlySet<T> {
	const toggled = new Set(chips)
	if (!toggled.delete(chip)) {
		toggled.add(chip)
	}
	return toggled
}

/** Each folder of the pictures once, in name order, for the folder chips. */
export function pictureFolders(pictures: readonly Picture<unknown>[], compareNames: (a: string, b: string) => number): string[] {
	return [...new Set(pictures.map((picture) => picture.folder))].sort(compareNames)
}

/** Why no picture passes, given how many the cull has and the view's default flags. */
export function emptyReason(filters: Filters, total: number, defaultFlags: ReadonlySet<Flag> = DEFAULT_FILTERS.flags): EmptyReason {
	if (total === 0) {
		return 'no-pictures'
	}
	return activeFilterCount(filters, defaultFlags) > 0 ? 'no-match' : 'none-left'
}

/** Whether an empty chip set or one holding the value. */
function chosen<T>(chips: ReadonlySet<T>, value: T): boolean {
	return chips.size === 0 || chips.has(value)
}

/** Whether the flag filter is the default one, the Cull view's unless given. */
export function isDefaultFlags(flags: ReadonlySet<Flag>, defaultFlags: ReadonlySet<Flag> = DEFAULT_FILTERS.flags): boolean {
	return flags.size === defaultFlags.size && [...flags].every((flag) => defaultFlags.has(flag))
}
