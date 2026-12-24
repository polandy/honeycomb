// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { isFolderPair, isFolderPairPage, lockedSide, pairTexts, PATH_BUDGET, shortenPath, visiblePairs } from '../../../src/logic/folder-pairs.ts'
import { pair, side } from '../folder-pairs-fixtures.ts'

const NONE = { root: '', kind: 'all', search: '', needsDecision: false } as const
const DEEP = 'Photos/Handy-Backup 2020/DCIM/Camera/Roll 2 of the holiday'

describe('shortenPath', () => {
	// spec: DUPLICATES-004.10
	it('keeps a path within the budget whole', () => {
		expect(shortenPath('Photos/2020/Trip', PATH_BUDGET.phone)).toBe('Photos/2020/Trip')
		expect(shortenPath('a'.repeat(PATH_BUDGET.phone), PATH_BUDGET.phone)).toBe('a'.repeat(PATH_BUDGET.phone))
	})

	// spec: DUPLICATES-004.10
	it('cuts the middle at the budget of each breakpoint and keeps the first and the last segment', () => {
		expect(PATH_BUDGET).toEqual({ desktop: 44, tablet: 34, phone: 26 })
		expect(shortenPath(DEEP, PATH_BUDGET.desktop)).toBe('Photos/…/DCIM/Camera/Roll 2 of the holiday')
		expect(shortenPath(DEEP.slice(0, 44), PATH_BUDGET.desktop)).toBe(DEEP.slice(0, 44))
		expect(shortenPath(DEEP, PATH_BUDGET.tablet)).toBe('Photos/…/Roll 2 of the holiday')
		expect(shortenPath(DEEP, PATH_BUDGET.phone)).toBe('Photos/…/Roll 2 of the holiday')
	})

	// spec: DUPLICATES-004.10
	it('keeps the leading segments that fit so pairs differing in a middle segment stay apart', () => {
		const a = shortenPath('Photos/2023/Sommer/Handy/170_FUJI', PATH_BUDGET.phone)
		const b = shortenPath('Photos/2024/Sommer/Handy/170_FUJI', PATH_BUDGET.phone)
		expect(a).toBe('Photos/2023/…/170_FUJI')
		expect(b).toBe('Photos/2024/…/170_FUJI')
		expect(shortenPath('Photos/2023-long-folder-name/x/170_FUJI', PATH_BUDGET.phone)).toBe('Photos/…/x/170_FUJI')
	})

	// spec: DUPLICATES-004.10
	it('keeps the trailing segment that differs when a long shared head fills the budget', () => {
		const a = shortenPath('Photos/Backups/2023-09-trip/64G/170_CAM', PATH_BUDGET.desktop - 10)
		const b = shortenPath('Photos/Backups/2023-09-trip/128G/170_CAM', PATH_BUDGET.desktop - 10)
		expect(a).toBe('Photos/Backups/…/64G/170_CAM')
		expect(b).toBe('Photos/Backups/…/128G/170_CAM')
		expect(shortenPath('Photos/2023-09-trip/64G/170_CAM', PATH_BUDGET.phone)).toBe('Photos/…/64G/170_CAM')
	})

	// spec: DUPLICATES-004.10
	it('cuts a path that fits the desktop budget but not the phone one', () => {
		const path = 'Photos/Handy-Backup/DCIM/Camera'
		expect(path.length).toBe(31)
		expect(shortenPath(path, PATH_BUDGET.desktop)).toBe(path)
		expect(shortenPath(path, PATH_BUDGET.tablet)).toBe(path)
		expect(shortenPath(path, PATH_BUDGET.phone)).toBe('Photos/…/DCIM/Camera')
	})

	it('never cuts a path of fewer than three segments', () => {
		const long = `${'a'.repeat(40)}/${'b'.repeat(40)}`
		expect(shortenPath(long, PATH_BUDGET.phone)).toBe(long)
		expect(shortenPath('', PATH_BUDGET.phone)).toBe('')
	})
})

describe('pairTexts', () => {
	const KEPT = 'Photos/Trip'
	const row = (id: string, a: string, b = KEPT) => pair(id, { a: side(1, a, 'backup'), b: side(2, b, 'trip') })
	const between = (variant: string) => `Photos/Shared-holiday-archive-2023/${variant}/Shared-camera-card-backup/170_CAM`
	const LONG_ONE = 'Card-of-the-first-camera-of-Anna-in-the-summer'
	const LONG_TWO = 'Card-of-the-second-camera-of-Ben-in-the-winter'
	const read = (pairs: ReturnType<typeof row>[], budget: number) => [...pairTexts(pairs, budget).values()].map(({ a, b }) => `${a} | ${b}`)

	// spec: DUPLICATES-004.16
	it.each(Object.entries(PATH_BUDGET))('gives no two different pairs the same text on a %s', (_, budget) => {
		const pairs = [
			row('first', between('64G').replace('Photos', 'Pictures')),
			row('middle-1', between('64G')),
			row('middle-2', between('128G')),
			row('last', `${between('64G')}-2`),
			row('long-1', between(LONG_ONE)),
			row('long-2', between(LONG_TWO)),
			row('second-side-1', KEPT, between('64G')),
			row('second-side-2', KEPT, between('128G')),
		]
		const texts = read(pairs, budget)
		expect(new Set(texts).size).toBe(pairs.length)
		const byId = pairTexts(pairs, budget)
		expect(byId.get('middle-1')?.a).toContain('/64G/')
		expect(byId.get('middle-2')?.a).toContain('/128G/')
		expect(byId.get('long-1')?.a).toContain(`/${LONG_ONE}/`)
		expect(byId.get('long-2')?.a).toContain(`/${LONG_TWO}/`)
		expect(byId.get('second-side-2')).toEqual({ a: KEPT, b: byId.get('middle-2')?.a })
	})

	// spec: DUPLICATES-004.16
	it('keeps the differing segment and drops the others to stay in the budget', () => {
		expect(read([row('1', between('64G')), row('2', between('128G'))], PATH_BUDGET.phone))
			.toEqual(['Photos/…/64G/…/170_CAM | Photos/Trip', 'Photos/…/128G/…/170_CAM | Photos/Trip'])
	})

	// spec: DUPLICATES-004.16
	it('drops the first segment before it goes over the budget', () => {
		expect(pairTexts([row('1', between('Nikon-Body-12')), row('2', between('Canon-Body-12'))], PATH_BUDGET.phone).get('1')?.a)
			.toBe('…/Nikon-Body-12/…/170_CAM')
	})

	// spec: DUPLICATES-004.16
	it('goes over the budget rather than cut a differing segment longer than it', () => {
		expect(pairTexts([row('1', between(LONG_ONE)), row('2', between(LONG_TWO))], PATH_BUDGET.phone).get('1')?.a)
			.toBe(`Photos/…/${LONG_ONE}/…/170_CAM`)
	})

	// spec: DUPLICATES-004.16
	it('keeps as many differing segments as tell three pairs apart', () => {
		const deep = (year: string, card: string) => `Photos/Shared-holiday-archive-2023/${year}/Shared-camera-card-backup/${card}/Shared-camera-folder-name/170_CAM`
		const texts = read([row('1', deep('2023', '64G')), row('2', deep('2023', '128G')), row('3', deep('2024', '64G'))], PATH_BUDGET.phone)
		expect(new Set(texts).size).toBe(3)
	})

	// spec: DUPLICATES-004.16
	it('leaves a row that already reads differently as it is', () => {
		const other = 'Photos/2023/Sommer/Handy/170_FUJI'
		const texts = pairTexts([row('1', between('64G')), row('2', between('128G')), row('3', other)], PATH_BUDGET.phone)
		expect(texts.get('3')).toEqual({ a: shortenPath(other, PATH_BUDGET.phone), b: KEPT })
		expect(pairTexts([row('1', between('64G'))], PATH_BUDGET.phone).get('1')?.a).toBe('Photos/…/170_CAM')
		expect(pairTexts([], PATH_BUDGET.phone).size).toBe(0)
	})

	// spec: DUPLICATES-004.16
	it.each(Object.entries(PATH_BUDGET))('tells a folder from the same one repeated a level deeper on a %s', (_, budget) => {
		const path = 'Photos/Holiday-archive-2023/Camera-card-backup'
		const texts = read([row('1', path), row('2', `${path}/Camera-card-backup`)], budget)
		expect(new Set(texts).size).toBe(2)
		expect(texts[1]).toContain('Camera-card-backup/Camera-card-backup')
	})

	// spec: DUPLICATES-004.16
	it.each(Object.entries(PATH_BUDGET))('keeps every mix of two repeated folder names apart on a %s', (_, budget) => {
		const names = ['Holiday-archive-2023', 'Camera-card-backup']
		let level = ['Photos']
		const paths: string[] = []
		for (let depth = 0; depth < 5; depth++) {
			level = level.flatMap((path) => names.map((name) => `${path}/${name}`))
			paths.push(...level)
		}
		expect(new Set(read(paths.map((path) => row(path, path)), budget)).size).toBe(paths.length)
	})

	it('stops for two pairs of the same folders', () => {
		const texts = read([row('1', between('64G')), row('2', between('64G'))], PATH_BUDGET.phone)
		expect(texts).toEqual(['Photos/…/170_CAM | Photos/Trip', 'Photos/…/170_CAM | Photos/Trip'])
	})
})

describe('visiblePairs', () => {
	const trip = pair('1', { savedBytes: 100 })
	const export_ = pair('2', { savedBytes: 900, a: side(1, 'Exports/Web', 'export'), b: side(2, 'Pictures/2023/2023-07 Sommer', 'trip'), decide: 3 })
	const slide = pair('3', { savedBytes: 500, state: 'selection', a: side(3, 'Photos/2015/2015-04 Rom', 'trip'), b: side(4, 'Photos/Diashow Rom 2015', 'slideshow') })
	const all = [trip, export_, slide]

	// spec: DUPLICATES-004.11
	it('lists every pair by space to free, largest first, without a filter', () => {
		expect(visiblePairs(all, NONE).map(({ id }) => id)).toEqual(['2', '3', '1'])
		expect(visiblePairs([], NONE)).toEqual([])
	})

	// spec: DUPLICATES-004.11
	it('keeps the pairs with a side in the library root, matched by whole segments', () => {
		expect(visiblePairs(all, { ...NONE, root: '/Photos' }).map(({ id }) => id)).toEqual(['3', '1'])
		expect(visiblePairs(all, { ...NONE, root: '/Pictures/2023' }).map(({ id }) => id)).toEqual(['2'])
		expect(visiblePairs(all, { ...NONE, root: '/Pho' })).toEqual([])
	})

	// spec: DUPLICATES-004.11
	it('keeps the pairs with a side of the kind', () => {
		expect(visiblePairs(all, { ...NONE, kind: 'slideshow' }).map(({ id }) => id)).toEqual(['3'])
		expect(visiblePairs(all, { ...NONE, kind: 'trip' }).map(({ id }) => id)).toEqual(['2', '3', '1'])
		expect(visiblePairs(all, { ...NONE, kind: 'import' })).toEqual([])
	})

	// spec: DUPLICATES-004.11
	it('searches both paths without case and ignores surrounding blanks', () => {
		expect(visiblePairs(all, { ...NONE, search: ' gardasee ' }).map(({ id }) => id)).toEqual(['1'])
		expect(visiblePairs(all, { ...NONE, search: 'DIASHOW' }).map(({ id }) => id)).toEqual(['3'])
		expect(visiblePairs(all, { ...NONE, search: '   ' })).toHaveLength(3)
		expect(visiblePairs(all, { ...NONE, search: 'nothing' })).toEqual([])
	})

	// spec: DUPLICATES-004.11
	it('keeps the pairs that need a decision and combines every filter', () => {
		expect(visiblePairs(all, { ...NONE, needsDecision: true }).map(({ id }) => id)).toEqual(['2'])
		expect(visiblePairs(all, { root: '/Photos', kind: 'trip', search: 'rom', needsDecision: false }).map(({ id }) => id)).toEqual(['3'])
		expect(visiblePairs(all, { root: '/Photos', kind: 'all', search: '', needsDecision: true })).toEqual([])
	})

	it('keeps the input order of pairs that free the same space', () => {
		const same = [pair('x', { savedBytes: 5 }), pair('y', { savedBytes: 5 })]
		expect(visiblePairs(same, NONE).map(({ id }) => id)).toEqual(['x', 'y'])
	})
})

describe('the server answer', () => {
	const raw = JSON.parse(JSON.stringify(pair('1'))) as Record<string, unknown>

	it('accepts a pair and a page of pairs', () => {
		expect(isFolderPair(raw)).toBe(true)
		expect(isFolderPairPage({ pairs: [raw], total: 1 })).toBe(true)
		expect(isFolderPairPage({ pairs: [], total: 0 })).toBe(true)
	})

	it('refuses a pair with an unknown kind or state, a missing side or a wrong type', () => {
		expect(isFolderPair({ ...raw, state: 'open' })).toBe(false)
		expect(isFolderPair({ ...raw, a: { ...(raw.a as object), kind: 'cloud' } })).toBe(false)
		expect(isFolderPair({ ...raw, b: undefined })).toBe(false)
		expect(isFolderPair({ ...raw, groups: '412' })).toBe(false)
		expect(isFolderPair({ ...raw, tiers: { exact: 1 } })).toBe(false)
		expect(isFolderPair(null)).toBe(false)
	})

	it('refuses a page without its pairs or total', () => {
		expect(isFolderPairPage({ pairs: [raw] })).toBe(false)
		expect(isFolderPairPage({ pairs: [{}], total: 1 })).toBe(false)
		expect(isFolderPairPage({ pairs: [], total: -1 })).toBe(false)
		expect(isFolderPairPage({ pairs: [], total: 1.5 })).toBe(false)
	})
})

describe('lockedSide', () => {
	// spec: DUPLICATES-006.15
	it('is the selection or slideshow side of a pair handled in Selection folders, else none', () => {
		const slideshow = side(503, 'Photos/Diashow Rom 2015', 'slideshow')
		expect(lockedSide(pair('1', { state: 'selection', b: slideshow }))).toBe(slideshow)
		expect(lockedSide(pair('1', { state: 'selection', a: slideshow }))).toBe(slideshow)
		expect(lockedSide(pair('1', { b: slideshow }))).toBeNull()
		expect(lockedSide(pair('1', { state: 'selection' }))).toBeNull()
	})
})
