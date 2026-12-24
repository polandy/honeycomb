// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateGroup } from './duplicates.ts'

import { normalizeRoot } from './library-roots.ts'

/** What a folder is for; it ranks which copy a pair keeps (DUPLICATES-008). */
export type FolderKind = 'trip' | 'other' | 'import' | 'export' | 'backup' | 'selection' | 'slideshow'

/** The kind names in the order of the kind filter, space separated. */
const KIND_NAMES = 'trip other import export backup selection slideshow'

/** Whether a name is a folder kind. */
function isFolderKind(name: unknown): name is FolderKind {
	return typeof name === 'string' && KIND_NAMES.split(' ').includes(name)
}

/** The kinds in the order of the kind filter. */
export const FOLDER_KINDS: readonly FolderKind[] = KIND_NAMES.split(' ').filter(isFolderKind)

/** Where a pair stands: nothing decided yet, a rule keeps one side, or handled by *Selection folders*. */
export type FolderPairState = 'no-rule' | 'rule' | 'selection'

/** The states by name. */
export const PAIR_STATE = { NO_RULE: 'no-rule', RULE: 'rule', SELECTION: 'selection' } as const satisfies Record<string, FolderPairState>

/** The sides of a pair, as a rule keeps one (DUPLICATES-007). */
const PAIR_SIDES = ['a', 'b'] as const

/** A side of a pair. */
export type PairSide = typeof PAIR_SIDES[number]

/** The kind filter that passes every kind. */
export const ALL_KINDS = 'all'

/** One folder of a pair with its counts (DUPLICATES-008). */
export interface FolderPairSide {
	readonly folderId: number
	readonly path: string
	readonly kind: FolderKind
	readonly overridden: boolean
	readonly pictures: number
	readonly copies: number
	readonly bytes: number
	readonly coverage: number
}

/** Two folders that share duplicate groups, as `GET /api/v1/duplicates/folders` gives it. */
export interface FolderPair {
	readonly id: string
	readonly groups: number
	readonly copies: number
	readonly bytes: number
	readonly savedBytes: number
	readonly tiers: { readonly exact: number, readonly same: number }
	readonly decide: number
	readonly check: number
	readonly moreFolders: number
	readonly state: FolderPairState
	/** The side a folder rule keeps, null without one. */
	readonly keep: PairSide | null
	readonly a: FolderPairSide
	readonly b: FolderPairSide
}

/** One page of the pairs with the number of all of them. */
export interface FolderPairPage {
	readonly pairs: FolderPair[]
	readonly total: number
}

/** The filters of the pair list; an empty root and `all` filter nothing. */
export interface FolderPairFilter {
	readonly root: string
	readonly kind: FolderKind | typeof ALL_KINDS
	readonly search: string
	readonly needsDecision: boolean
}

/** The width classes a path is cut for. */
export type PathBreakpoint = 'desktop' | 'tablet' | 'phone'

/** The most characters of a whole path per breakpoint; longer paths lose their middle, unless rows would read alike. */
export const PATH_BUDGET: Readonly<Record<PathBreakpoint, number>> = { desktop: 44, tablet: 34, phone: 26 }

const MIDDLE = '…'
const HOME = '/'
const MIN_SEGMENTS_TO_CUT = 3

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

/** The segments of `keep` in order, each run of the others as one ellipsis. */
function renderSegments(segments: readonly string[], keep: ReadonlySet<number>): string {
	return segments.flatMap((segment, index) => keep.has(index) ? [segment] : index === 0 || keep.has(index - 1) ? [MIDDLE] : []).join('/')
}

/** A path cut to the budget: first, last and `kept` segments stay, then leading and trailing ones take turns while they fit; a short path or one of two segments stays whole. */
export function shortenPath(path: string, budget: number, kept: ReadonlySet<number> = new Set()): string {
	const segments = path.split('/')
	if (path.length <= budget || segments.length < MIN_SEGMENTS_TO_CUT) {
		return path
	}
	const last = segments.length - 1
	const shown = new Set([0, last, ...kept])
	const least = renderSegments(segments, shown)
	if (least.length > budget) {
		// The first segment goes before a kept one does; if that is not enough, the text wraps.
		const headless = renderSegments(segments, new Set([...kept, last]))
		return kept.size > 0 && headless.length <= budget ? headless : least
	}
	const take = (index: number) => {
		const fits = renderSegments(segments, new Set([...shown, index])).length <= budget
		if (fits) {
			shown.add(index)
		}
		return fits
	}
	let from = 1
	let to = last - 1
	let growHead = true
	let growTail = true
	while (from <= to && (growHead || growTail)) {
		growHead = growHead && take(from)
		from += growHead ? 1 : 0
		growTail = from <= to && growTail && take(to)
		to -= growTail ? 1 : 0
	}
	return renderSegments(segments, shown)
}

/** The shortened paths of a pair's two sides. */
export type PairTexts = Readonly<Record<PairSide, string>>

/** Adds to `kept` the shortest hidden segment in which `path` differs from one of `others` by position, else the last hidden one; false when none is left. */
function keepDifference(path: string, others: readonly string[], kept: Set<number>): boolean {
	const segments = path.split('/')
	const split = others.filter((other) => other !== path).map((other) => other.split('/'))
	if (split.length === 0) {
		return false
	}
	const hidden = segments.slice(0, -1).map((segment, index) => ({ segment, index })).filter(({ index }) => !kept.has(index))
	const differing = hidden.filter(({ segment, index }) => split.some((other) => other[index] !== segment))
	// A folder repeated deeper differs in no position, so the path grows from its end.
	const next = differing.toSorted((first, second) => first.segment.length - second.segment.length)[0] ?? hidden.at(-1)
	if (next !== undefined) {
		kept.add(next.index)
	}
	return next !== undefined
}

/** The texts of the listed pairs by id; rows that would read alike keep the segments in which their paths differ. */
export function pairTexts(pairs: readonly FolderPair[], budget: number): Map<string, PairTexts> {
	const rows = pairs.map((pair) => ({ pair, kept: { a: new Set<number>(), b: new Set<number>() } }))
	const textsOf = ({ pair, kept }: typeof rows[number]): PairTexts => ({ a: shortenPath(pair.a.path, budget, kept.a), b: shortenPath(pair.b.path, budget, kept.b) })
	// Kept segments only grow, so this ends.
	let grew = true
	while (grew) {
		grew = false
		const alike = new Map<string, typeof rows>()
		for (const row of rows) {
			const key = JSON.stringify(textsOf(row))
			alike.set(key, [...alike.get(key) ?? [], row])
		}
		for (const group of alike.values()) {
			for (const side of PAIR_SIDES) {
				const paths = group.map(({ pair }) => pair[side].path)
				for (const { pair, kept } of group) {
					grew = keepDifference(pair[side].path, paths, kept[side]) || grew
				}
			}
		}
	}
	return new Map(rows.map((row) => [row.pair.id, textsOf(row)]))
}

/** Whether a value is one side of a pair. */
function isSide(value: unknown): value is FolderPairSide {
	return isRecord(value) && isCount(value.folderId) && typeof value.path === 'string' && isFolderKind(value.kind)
		&& typeof value.overridden === 'boolean' && isCount(value.pictures) && isCount(value.copies) && isCount(value.bytes) && isCount(value.coverage)
}

/** Whether a value is one pair as the server sends it. */
export function isFolderPair(value: unknown): value is FolderPair {
	return isRecord(value) && typeof value.id === 'string' && isCount(value.groups) && isCount(value.copies) && isCount(value.bytes) && isCount(value.savedBytes)
		&& isRecord(value.tiers) && isCount(value.tiers.exact) && isCount(value.tiers.same)
		&& isCount(value.decide) && isCount(value.check) && isCount(value.moreFolders)
		&& Object.values(PAIR_STATE).some((state) => state === value.state) && (value.keep === null || PAIR_SIDES.some((side) => side === value.keep))
		&& isSide(value.a) && isSide(value.b)
}

/** Whether a value is a page of pairs with its total. */
export function isFolderPairPage(value: unknown): value is FolderPairPage {
	return isRecord(value) && Array.isArray(value.pairs) && value.pairs.every(isFolderPair) && isCount(value.total)
}

/** Whether `path`, relative to the user's files, is the root or lies in it. */
function inRoot(path: string, root: string): boolean {
	const own = normalizeRoot(path)
	const top = normalizeRoot(root)
	return top === HOME || own === top || own.startsWith(`${top}/`)
}

/** The pairs that pass the filters, the largest saving first; pairs of one saving keep their order. */
export function visiblePairs(pairs: readonly FolderPair[], filter: FolderPairFilter): FolderPair[] {
	const search = filter.search.trim().toLowerCase()
	return pairs
		.filter((pair) => (filter.root === '' || inRoot(pair.a.path, filter.root) || inRoot(pair.b.path, filter.root))
			&& (filter.kind === ALL_KINDS || pair.a.kind === filter.kind || pair.b.kind === filter.kind)
			&& (search === '' || `${pair.a.path}\n${pair.b.path}`.toLowerCase().includes(search))
			&& (!filter.needsDecision || pair.decide > 0))
		.toSorted((first, second) => second.savedBytes - first.savedBytes)
}

/** The groups that have a copy in each of the pair's two folders. */
export function pairGroups(groups: readonly DuplicateGroup[], pair: FolderPair): DuplicateGroup[] {
	return groups.filter((group) => group.copies.some(({ folder }) => folder === pair.a.path) && group.copies.some(({ folder }) => folder === pair.b.path))
}

/** The kinds whose copies belong to *Selection folders* (DUPLICATES-006). */
const SELECTION_KINDS: readonly FolderKind[] = ['selection', 'slideshow']

/** The side a pair handled in *Selection folders* hands off, the first of a selection or slideshow kind; null for any other pair. */
export function lockedSide(pair: FolderPair): FolderPairSide | null {
	return pair.state === PAIR_STATE.SELECTION ? [pair.a, pair.b].find((each) => SELECTION_KINDS.includes(each.kind)) ?? null : null
}
