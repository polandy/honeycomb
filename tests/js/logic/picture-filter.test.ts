// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'
import type { SourceEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { Filters } from '../../../src/logic/picture-filter.ts'

import { describe, expect, it } from 'vitest'
import { isDecided, UNDECIDED } from '../../../src/logic/decision.ts'
import {
	activeFilterCount,
	DEFAULT_FILTERS,
	emptyReason,
	filterPictures,
	filtersByDecision,
	flagCounts,
	matchesFilters,
	nextComparison,
	pairingKind,
	pictureFolders,
	progress,
	toggleChip,
} from '../../../src/logic/picture-filter.ts'
import { listingEntry, pictureOf, picturesOf } from './listing-entries.ts'

const SHAKY = { exposureTime: 1 / 15, focalLength: 200, focalLength35: 300, aperture: null, iso: null }
const STEADY = { ...SHAKY, exposureTime: 1 / 1000 }

const compareNames = new Intl.Collator('en', { numeric: true }).compare
const pair = pictureOf(listingEntry(1, '/P/A.NEF'), listingEntry(2, '/P/A.JPG'))
const jpegOnly = pictureOf(listingEntry(3, '/P/B.JPG'))
const rawOnly = pictureOf(listingEntry(4, '/Q/C.NEF'))

/** The default filters with the given fields changed. */
function filters(fields: Partial<Filters>): Filters {
	return { ...DEFAULT_FILTERS, ...fields }
}

/** Whether the untagged picture passes. */
function matchesUntagged(picture: Picture<SourceEntry>, chosen: Decision, active: Filters): boolean {
	return matchesFilters(picture, chosen, [], active)
}

/** An undecided decision with the given fields changed. */
function decision(fields: Partial<Decision>): Decision {
	return { ...UNDECIDED, ...fields }
}

describe('pairingKind', () => {
	it.each([
		[pair, 'pair'],
		[jpegOnly, 'rendered-only'],
		[rawOnly, 'raw-only'],
	] as const)('of %o is %s', (picture, expected) => {
		expect(pairingKind(picture)).toBe(expected)
	})
})

describe('nextComparison', () => {
	// spec: GRID-002.3
	it('cycles at least → at most → exactly → at least', () => {
		expect(nextComparison('at-least')).toBe('at-most')
		expect(nextComparison('at-most')).toBe('exactly')
		expect(nextComparison('exactly')).toBe('at-least')
	})
})

describe('matchesFilters', () => {
	// spec: GRID-002.1
	it('shows everything but rejects by default', () => {
		expect(DEFAULT_FILTERS.flags).toEqual(new Set(['picked', 'unflagged']))
		expect(matchesUntagged(pair, decision({ flag: 'picked' }), DEFAULT_FILTERS)).toBe(true)
		expect(matchesUntagged(pair, decision({}), DEFAULT_FILTERS)).toBe(true)
		expect(matchesUntagged(pair, decision({ flag: 'rejected' }), DEFAULT_FILTERS)).toBe(false)
	})

	it.each([
		[[], 'rejected', true],
		[[], 'picked', true],
		[[], 'unflagged', true],
		[['rejected'], 'rejected', true],
		[['rejected'], 'picked', false],
		[['picked', 'rejected'], 'picked', true],
		[['picked', 'rejected'], 'rejected', true],
		[['picked', 'rejected'], 'unflagged', false],
		[['unflagged'], 'unflagged', true],
		[['unflagged'], 'picked', false],
	// spec: GRID-002.2
	] as const)('with the flags %j pressed shows %s: %s', (pressed, flag, expected) => {
		expect(matchesUntagged(pair, decision({ flag }), filters({ flags: new Set(pressed) }))).toBe(expected)
	})

	it.each([
		['at-least', 3, [false, false, false, true, true, true]],
		['at-most', 3, [true, true, true, true, false, false]],
		['exactly', 3, [false, false, false, true, false, false]],
		['at-least', 0, [true, true, true, true, true, true]],
	// spec: GRID-002.3
	] as const)('with rating %s %d matches ratings 0–5 as %o', (comparison, rating, expected) => {
		const ratingFilter = filters({ rating, comparison })

		expect([0, 1, 2, 3, 4, 5].map((stars) => matchesUntagged(pair, decision({ rating: stars }), ratingFilter))).toEqual(expected)
	})

	// spec: GRID-002.3
	it('ignores the comparison while no rating is chosen', () => {
		expect(matchesUntagged(pair, decision({ rating: 0 }), filters({ comparison: 'exactly' }))).toBe(true)
	})

	// spec: GRID-002.4
	it('matches any of the chosen colour labels', () => {
		const redOrGreen = filters({ colourLabels: new Set(['red', 'green']) })

		expect(matchesUntagged(pair, decision({ colourLabel: 'green' }), redOrGreen)).toBe(true)
		expect(matchesUntagged(pair, decision({ colourLabel: 'blue' }), redOrGreen)).toBe(false)
		expect(matchesUntagged(pair, decision({ colourLabel: null }), redOrGreen)).toBe(false)
	})

	// spec: GRID-002.4
	it('matches any of the chosen pairing kinds', () => {
		const singles = filters({ pairings: new Set(['rendered-only', 'raw-only']) })

		expect([pair, jpegOnly, rawOnly].map((picture) => matchesUntagged(picture, UNDECIDED, singles))).toEqual([false, true, true])
	})

	it.each([
		[['marked'], true, true],
		[['marked'], false, false],
		[['not-marked'], false, true],
		[['not-marked'], true, false],
		[['marked', 'not-marked'], false, true],
	// spec: GRID-002.4
	] as const)('with Keep RAW %o matches a marker %s: %s', (chips, keepRaw, expected) => {
		expect(matchesUntagged(pair, decision({ keepRaw }), filters({ keepRaw: new Set(chips) }))).toBe(expected)
	})

	// spec: GRID-002.4
	it('matches any of the chosen folders', () => {
		const folderP = filters({ folders: new Set(['/P']) })

		expect(matchesUntagged(jpegOnly, UNDECIDED, folderP)).toBe(true)
		expect(matchesUntagged(rawOnly, UNDECIDED, folderP)).toBe(false)
	})

	// spec: GRID-002.5
	it('needs every active group to match', () => {
		const redAndThreeStars = filters({ colourLabels: new Set(['red']), rating: 3 })

		expect(matchesUntagged(pair, decision({ colourLabel: 'red', rating: 4 }), redAndThreeStars)).toBe(true)
		expect(matchesUntagged(pair, decision({ colourLabel: 'red', rating: 2 }), redAndThreeStars)).toBe(false)
		expect(matchesUntagged(pair, decision({ colourLabel: 'blue', rating: 4 }), redAndThreeStars)).toBe(false)
	})
})

describe('matchesFilters with tags', () => {
	const chosen = filters({ tags: new Set(['Places/Italy', 'Anna']) })

	// spec: TAGS-004.1, TAGS-004.2
	it('passes a picture with every chosen tag, a parent matching beneath it', () => {
		expect(matchesFilters(pair, UNDECIDED, ['Anna', 'Places/Italy/Dolomites'], chosen)).toBe(true)
		expect(matchesFilters(pair, UNDECIDED, ['Places/Italy'], chosen)).toBe(false)
		expect(matchesFilters(pair, UNDECIDED, [], DEFAULT_FILTERS)).toBe(true)
	})

	// spec: TAGS-004.1
	it('combines with the other groups', () => {
		expect(matchesFilters(pair, decision({ flag: 'rejected' }), ['Anna', 'Places/Italy'], chosen)).toBe(false)
	})
})

describe('matchesFilters with hints', () => {
	const shaky = pictureOf(listingEntry(5, '/P/D.JPG', { exposure: SHAKY }))
	const steady = pictureOf(listingEntry(6, '/P/E.JPG', { exposure: STEADY }))
	const unknown = pictureOf(listingEntry(7, '/P/F.JPG'))
	const chosen = filters({ hints: new Set(['shake-risk']) })

	// spec: SERIES-009.5
	it('lets only pictures at risk pass while the chip is pressed', () => {
		expect([shaky, steady, unknown].map((picture) => matchesFilters(picture, UNDECIDED, [], chosen))).toEqual([true, false, false])
		expect([shaky, steady, unknown].map((picture) => matchesFilters(picture, UNDECIDED, [], DEFAULT_FILTERS))).toEqual([true, true, true])
	})

	// spec: SERIES-009.5
	it('counts as one active filter group', () => {
		expect(activeFilterCount(chosen)).toBe(1)
		expect(emptyReason(chosen, 3)).toBe('no-match')
	})
})

describe('filterPictures', () => {
	it('keeps the matching pictures in their order', () => {
		const decisions = new Map([[pair, decision({ flag: 'rejected' })]])

		const shown = filterPictures([rawOnly, pair, jpegOnly], (picture) => decisions.get(picture) ?? UNDECIDED, () => [], DEFAULT_FILTERS)

		expect(shown).toEqual([rawOnly, jpegOnly])
	})

	it('asks each picture\'s decision once, and hands it to the kept test', () => {
		const asked: Picture<SourceEntry>[] = []
		const rejected = decision({ flag: 'rejected' })

		const shown = filterPictures([pair, jpegOnly], (picture) => (asked.push(picture), rejected), () => [], DEFAULT_FILTERS, (picture, given) => picture === pair && given === rejected)

		expect(shown).toEqual([pair])
		expect(asked).toEqual([pair, jpegOnly])
	})
})

describe('filtersByDecision', () => {
	it.each([
		['the defaults, which leave out rejected', true, {}],
		['every flag', false, { flags: new Set(['picked', 'unflagged', 'rejected'] as const) }],
		['no flag chosen', false, { flags: new Set<never>() }],
		['a rating', true, { flags: new Set<never>(), rating: 2 }],
		['a colour label', true, { flags: new Set<never>(), colourLabels: new Set(['red'] as const) }],
		['Keep RAW', true, { flags: new Set<never>(), keepRaw: new Set(['marked'] as const) }],
		['folders, pairings, tags and hints', false, { flags: new Set<never>(), folders: new Set(['/P']), pairings: new Set(['pair'] as const), tags: new Set(['a']), hints: new Set(['shake-risk'] as const) }],
	] as const)('with %s is %s', (_, expected, fields) => {
		expect(filtersByDecision(filters(fields as Partial<Filters>))).toBe(expected)
	})
})

describe('progress', () => {
	// spec: GRID-002.7
	it('counts the picked and rejected pictures of all', () => {
		const decisions = new Map([[pair, decision({ flag: 'rejected' })], [jpegOnly, decision({ flag: 'picked' })], [rawOnly, decision({ rating: 5 })]])

		expect(progress([pair, jpegOnly, rawOnly], (picture) => isDecided(decisions.get(picture)!))).toEqual({ decided: 2, total: 3 })
	})

	// spec: SERIES-005.14
	it('counts what the given test counts as decided', () => {
		expect(progress([pair, jpegOnly, rawOnly], (picture) => picture !== rawOnly)).toEqual({ decided: 2, total: 3 })
	})
})

describe('flagCounts', () => {
	// spec: GRID-002.13
	it('counts the pictures of each flag, however the filters stand', () => {
		const decisions = new Map([[pair, decision({ flag: 'rejected' })], [jpegOnly, decision({ flag: 'picked' })], [rawOnly, decision({ flag: 'rejected' })]])

		expect(flagCounts([pair, jpegOnly, rawOnly], (picture) => decisions.get(picture)!)).toEqual({ picked: 1, unflagged: 0, rejected: 2 })
	})

	// spec: GRID-002.13
	it('is zero for each flag of no pictures', () => {
		expect(flagCounts([], () => UNDECIDED)).toEqual({ picked: 0, unflagged: 0, rejected: 0 })
	})
})

describe('activeFilterCount', () => {
	it('is 0 for the defaults, whatever the comparison', () => {
		expect(activeFilterCount(filters({ comparison: 'exactly' }))).toBe(0)
	})

	// spec: GRID-002.6
	it('counts the flag filter once when it differs from its default, however it differs', () => {
		expect(activeFilterCount(filters({ flags: new Set() }))).toBe(1)
		expect(activeFilterCount(filters({ flags: new Set(['rejected']) }))).toBe(1)
		expect(activeFilterCount(filters({ flags: new Set(['unflagged', 'picked']) }))).toBe(0)
	})

	// spec: GRID-002.16
	it('measures the flag filter against the Browse default of no chip pressed', () => {
		expect(activeFilterCount(filters({ flags: new Set() }), new Set())).toBe(0)
		expect(activeFilterCount(filters({ flags: new Set(['picked', 'unflagged']) }), new Set())).toBe(1)
		expect(emptyReason(filters({ flags: new Set() }), 3, new Set())).toBe('none-left')
		expect(emptyReason(filters({ flags: new Set(['picked']) }), 3, new Set())).toBe('no-match')
	})

	// spec: GRID-002.6
	it('counts each group with a choice once', () => {
		const active = filters({
			rating: 0,
			colourLabels: new Set(['red', 'blue']),
			flags: new Set(['picked']),
			pairings: new Set(['pair']),
			keepRaw: new Set(['marked']),
			folders: new Set(['/P']),
		})

		expect(activeFilterCount(active)).toBe(6)
	})

	// spec: TAGS-004.6
	it('counts each chosen tag', () => {
		expect(activeFilterCount(filters({ rating: 0, tags: new Set(['Anna', 'Places']) }))).toBe(3)
	})
})

describe('toggleChip', () => {
	it('adds a chip that is off and removes one that is on, leaving the given set alone', () => {
		const chips = new Set(['red'])

		expect(toggleChip(chips, 'green')).toEqual(new Set(['red', 'green']))
		expect(toggleChip(chips, 'red')).toEqual(new Set())
		expect(chips).toEqual(new Set(['red']))
	})
})

describe('pictureFolders', () => {
	it('lists each folder of the pictures once, in name order', () => {
		const pictures = picturesOf(['/B/1.JPG', '/A/IMG_10/1.JPG', '/A/IMG_9/1.JPG', '/B/2.JPG'].map((path, index) => listingEntry(index, path)))

		expect(pictureFolders(pictures, compareNames)).toEqual(['/A/IMG_9', '/A/IMG_10', '/B'])
	})
})

describe('emptyReason', () => {
	it.each([
		['no pictures at all', DEFAULT_FILTERS, 0, 'no-pictures'],
		['every picture rejected under the default flag filter', DEFAULT_FILTERS, 3, 'none-left'],
		['an active filter', filters({ rating: 5 }), 3, 'no-match'],
		['a flag filter other than the default', filters({ flags: new Set(['picked']) }), 3, 'no-match'],
		['no flag pressed', filters({ flags: new Set() }), 3, 'no-match'],
		['a tag chosen', filters({ tags: new Set(['Anna']) }), 3, 'no-match'],
	// spec: GRID-002.11
	] as const)('of an empty view is %s', (_case, active, total, expected) => {
		expect(emptyReason(active, total)).toBe(expected)
	})
})

describe('the filter Edited', () => {
	const pictures = [pair, jpegOnly, rawOnly]
	const isEdited = (picture: Picture<unknown>) => picture !== jpegOnly

	// spec: EDIT-007.4, GRID-002.19
	it('passes exactly the photos with an edit, and asks for none while it is off', () => {
		const asked: Picture<unknown>[] = []
		const ask = (picture: Picture<unknown>) => {
			asked.push(picture)
			return isEdited(picture)
		}
		const shown = (active: Filters) => filterPictures(pictures, () => UNDECIDED, () => [], active, undefined, ask)

		expect(shown(DEFAULT_FILTERS)).toEqual(pictures)
		expect(asked).toEqual([])
		expect(shown(filters({ edited: new Set(['edited']) }))).toEqual([pair, rawOnly])
		expect(matchesFilters(pair, UNDECIDED, [], filters({ edited: new Set(['edited']) }))).toBe(false)
	})

	// spec: GRID-002.19
	it('narrows the other groups and counts as one filter', () => {
		const active = filters({ edited: new Set(['edited']), pairings: new Set(['pair', 'rendered-only']) })

		expect(filterPictures(pictures, () => UNDECIDED, () => [], active, undefined, isEdited)).toEqual([pair])
		expect(activeFilterCount(active)).toBe(2)
		expect(filtersByDecision(filters({ edited: new Set(['edited']), flags: new Set() }))).toBe(false)
	})
})
