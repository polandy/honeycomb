// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../../../src/logic/decision.ts'
import type { Filters } from '../../../src/logic/picture-filter.ts'
import type { SubtreeSection } from '../../../src/logic/subtree-sections.ts'

import { describe, expect, it } from 'vitest'
import { buildHierarchy, findLevel } from '../../../src/logic/folder-hierarchy.ts'
import { DEFAULT_FILTERS } from '../../../src/logic/picture-filter.ts'
import { isSectioned, pendingPhotos, sectionGroups, sectionsToList, subtreeCounts, subtreeSections, subtreeToolbar, withState } from '../../../src/logic/subtree-sections.ts'
import { row } from './folder-fixtures.ts'

const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })
const ALL: Filters = { ...DEFAULT_FILTERS, flags: new Set<Flag>(['picked', 'unflagged', 'rejected']) }

/** A section of `photos` photos split 40/40/20 % undecided, picked and rejected. */
function section(path: string, photos: number, state: SubtreeSection['state'] = 'waiting'): SubtreeSection {
	return { row: row({ path, photos, undecided: photos * 0.4, picked: photos * 0.4, rejected: photos * 0.2 }), state }
}

describe('subtreeSections', () => {
	it('takes every folder with photos of the subtree in the grid\'s folder order, none listed yet', () => {
		const tree = buildHierarchy(['/Photos'], [
			row({ fileId: 1, path: '/Photos/2026/B' }),
			row({ fileId: 2, path: '/Photos/2026' }),
			row({ fileId: 3, path: '/Photos/2026/A10' }),
			row({ fileId: 4, path: '/Photos/2026/A2' }),
			row({ fileId: 5, path: '/Photos/2026/Empty', photos: 0, picked: 0, rejected: 0, undecided: 0 }),
		])

		const sections = subtreeSections(findLevel(tree, '/Photos/2026')!, compare)

		expect(sections.map((one) => [one.row.path, one.state])).toEqual([
			['/Photos/2026', 'waiting'],
			['/Photos/2026/A2', 'waiting'],
			['/Photos/2026/A10', 'waiting'],
			['/Photos/2026/B', 'waiting'],
		])
	})
})

describe('isSectioned', () => {
	const tree = buildHierarchy(['/Photos'], [row({ fileId: 1, path: '/Photos/a', photos: 15_000 }), row({ fileId: 2, path: '/Photos/b', photos: 5_000 }), row({ fileId: 3, path: '/Photos/c', photos: 1 })])

	it.each([
		['a subtree over the limit with its subfolders', '/Photos', true, true],
		['a subtree at the limit', '/Photos/a', true, false],
		['the same folder without its subfolders', '/Photos', false, false],
	])('lists by section for %s: %s', (_case, path, subfolders, sectioned) => {
		expect(isSectioned(findLevel(tree, path)!, subfolders, { kind: 'same-folder' })).toBe(sectioned)
	})

	it('lists at once while RAW and JPEG pair from separate subfolders', () => {
		expect(isSectioned(findLevel(tree, '/Photos')!, true, { kind: 'separate-subfolders', rawSubfolder: 'RAW', renderedSubfolder: 'JPG' })).toBe(false)
	})
})

describe('sectionsToList', () => {
	const sections = [section('/a', 10), section('/b', 10), section('/c', 10, 'listed'), section('/d', 10, 'failed'), section('/e', 10)]

	it('starts the nearest waiting sections, two at a time', () => {
		expect(sectionsToList(sections, ['/e', '/c', '/d', '/b', '/a'])).toEqual(['/e', '/b'])
	})

	it('starts only as many as the sections already listing leave room for', () => {
		expect(sectionsToList(withState(sections, '/a', 'listing'), ['/e', '/b'])).toEqual(['/e'])
		expect(sectionsToList(withState(withState(sections, '/a', 'listing'), '/b', 'listing'), ['/e'])).toEqual([])
	})

	it('starts nothing when no section is near', () => {
		expect(sectionsToList(sections, [])).toEqual([])
	})
})

describe('withState', () => {
	it('changes the one section and keeps the others', () => {
		const sections = [section('/a', 10), section('/b', 10)]

		expect(withState(sections, '/b', 'failed').map((one) => one.state)).toEqual(['waiting', 'failed'])
		expect(withState(sections, '/x', 'failed')).toEqual(sections)
	})
})

describe('pendingPhotos', () => {
	it('keeps a section not listed as high as its photos', () => {
		expect(pendingPhotos(section('/a', 100), ALL)).toBe(100)
		expect(pendingPhotos(section('/a', 100, 'failed'), ALL)).toBe(100)
	})

	it('keeps no room for a listed section, its photos are in the grid', () => {
		expect(pendingPhotos(section('/a', 100, 'listed'), ALL)).toBe(0)
	})

	it('counts the photos of the pressed flags while only the flag filter narrows', () => {
		expect(pendingPhotos(section('/a', 100), { ...ALL, flags: new Set<Flag>(['picked', 'rejected']) })).toBe(60)
		expect(pendingPhotos(section('/a', 100), { ...ALL, flags: new Set<Flag>(['unflagged']) })).toBe(40)
	})

	it('counts every photo while no flag is pressed, which shows them all', () => {
		expect(pendingPhotos(section('/a', 100), { ...ALL, flags: new Set<Flag>() })).toBe(100)
	})

	it('counts every photo under another filter, which needs the listing', () => {
		expect(pendingPhotos(section('/a', 100), { ...ALL, flags: new Set<Flag>(['picked']), rating: 3 })).toBe(100)
	})

	it('holds no more than the picture limit a folder lists', () => {
		expect(pendingPhotos(section('/a', 25_000), ALL)).toBe(20_000)
	})
})

describe('subtreeCounts', () => {
	it('counts the sections not listed from their summaries', () => {
		const counts = subtreeCounts([section('/a', 100), section('/b', 50, 'listed'), section('/c', 10, 'failed')], ALL)

		expect(counts).toEqual({ photos: 110, decided: 66, flags: { picked: 44, unflagged: 44, rejected: 22 }, shown: 110, partial: false })
	})

	// spec: BROWSE-005.11
	it('counts the unflagged pictures of done series in a section not listed as decided, as the folder picker does', () => {
		const inDoneSeries = { row: row({ path: '/a', photos: 10, picked: 1, rejected: 1, undecided: 5 }), state: 'waiting' as const }

		expect(subtreeCounts([inDoneSeries], ALL)).toMatchObject({ photos: 10, decided: 5, flags: { picked: 1, unflagged: 5, rejected: 1 } })
	})

	it('counts nothing once every section is listed', () => {
		expect(subtreeCounts([section('/a', 100, 'listed')], ALL)).toEqual({ photos: 0, decided: 0, flags: { picked: 0, unflagged: 0, rejected: 0 }, shown: 0, partial: false })
	})

	it('shows the photos of the pressed flags of the sections not listed', () => {
		expect(subtreeCounts([section('/a', 100)], { ...ALL, flags: new Set<Flag>(['picked']) })).toMatchObject({ photos: 100, shown: 40, partial: false })
	})

	it('marks the shown count partial under another filter while a section is not listed', () => {
		expect(subtreeCounts([section('/a', 100), section('/b', 10, 'listed')], { ...ALL, rating: 3 })).toMatchObject({ shown: 0, partial: true })
		expect(subtreeCounts([section('/b', 10, 'listed')], { ...ALL, rating: 3 })).toMatchObject({ shown: 0, partial: false })
	})
})

describe('subtreeToolbar', () => {
	const listed = { flags: { picked: 1, unflagged: 2, rejected: 0 }, decided: 1, total: 3, shown: 3 }

	// spec: BROWSE-005.5, GRID-002.18
	it('adds the sections not listed to the listed photos\' chips and progress', () => {
		const counts = subtreeCounts([section('/a', 100), section('/b', 3, 'listed')], ALL)

		expect(subtreeToolbar(listed, counts)).toEqual({ flags: { picked: 41, unflagged: 42, rejected: 20 }, decided: 61, total: 103, shown: null, partial: false })
	})

	// spec: BROWSE-005.6
	it('moves the chips by one when a listed photo is decided', () => {
		const counts = subtreeCounts([section('/a', 100)], ALL)

		expect(subtreeToolbar({ ...listed, flags: { picked: 1, unflagged: 1, rejected: 1 }, decided: 2 }, counts).flags).toEqual({ picked: 41, unflagged: 41, rejected: 21 })
	})

	it('shows the photos of the pressed flags while they hide some', () => {
		const counts = subtreeCounts([section('/a', 100)], { ...ALL, flags: new Set<Flag>(['picked']) })

		expect(subtreeToolbar({ ...listed, shown: 1 }, counts)).toMatchObject({ total: 103, shown: 41, partial: false })
	})

	// spec: BROWSE-005.7
	it('marks the shown count partial under another filter', () => {
		const counts = subtreeCounts([section('/a', 100)], { ...ALL, rating: 3 })

		expect(subtreeToolbar({ ...listed, shown: 2 }, counts)).toMatchObject({ total: 103, shown: 2, partial: true })
	})
})

describe('sectionGroups', () => {
	const grid = (folder: string, pending: number, state: SubtreeSection['state']) => ({ folder, pending, state })

	it('gives each section its run of listed pictures and an empty run while it holds only placeholders', () => {
		const groups = sectionGroups([grid('/a', 5, 'waiting'), grid('/b', 0, 'listed'), grid('/c', 2, 'failed')], [{ folder: '/b', start: 0, count: 3 }])

		expect(groups).toEqual([
			{ folder: '/a', start: 0, count: 0, pending: 5, state: 'waiting' },
			{ folder: '/b', start: 0, count: 3, pending: 0, state: 'listed' },
			{ folder: '/c', start: 3, count: 0, pending: 2, state: 'failed' },
		])
	})

	it('keeps a run of a folder no section names in its place', () => {
		const groups = sectionGroups([grid('/a', 0, 'listed'), grid('/c', 1, 'waiting')], [{ folder: '/a', start: 0, count: 1 }, { folder: '/b', start: 1, count: 2 }])

		expect(groups.map((group) => [group.folder, group.start, group.count, group.state])).toEqual([['/a', 0, 1, 'listed'], ['/b', 1, 2, null], ['/c', 3, 0, 'waiting']])
	})
})
