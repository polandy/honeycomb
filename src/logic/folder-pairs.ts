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

/** The most characters of a whole path per breakpoint; longer paths lose their middle. */
export const PATH_BUDGET: Readonly<Record<PathBreakpoint, number>> = { desktop: 44, tablet: 34, phone: 26 }

const MIDDLE = '…'
const HOME = '/'
const MIN_SEGMENTS_TO_CUT = 3

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

/** A path cut in the middle to the budget: the first and last segment stay, then leading and trailing segments take turns while they fit, so pairs differing in a middle segment stay apart; a short path or one of two segments stays as it is. */
export function shortenPath(path: string, budget: number): string {
	const segments = path.split('/')
	if (path.length <= budget || segments.length < MIN_SEGMENTS_TO_CUT) {
		return path
	}
	const head = [segments.slice(0, 1).join('')]
	const tail = segments.slice(-1)
	const length = () => head.join('/').length + `/${MIDDLE}/`.length + tail.join('/').length
	const fits = (segment: string) => length() + 1 + segment.length <= budget
	let from = 1
	let to = segments.length - 2
	let growHead = true
	let growTail = true
	while (from <= to && (growHead || growTail)) {
		const front = segments[from] ?? ''
		const back = segments[to] ?? ''
		if (growHead && fits(front)) {
			head.push(front)
			from++
		} else {
			growHead = false
		}
		if (from <= to && growTail && fits(back)) {
			tail.unshift(back)
			to--
		} else {
			growTail = false
		}
	}
	return `${head.join('/')}/${MIDDLE}/${tail.join('/')}`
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
