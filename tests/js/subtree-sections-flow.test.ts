// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListEntries } from '../../src/folders/folder-count.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { ListedAccess } from '../../src/logic/writability.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useSubtreeSections } from '../../src/browse/subtree-sections-flow.ts'
import { buildHierarchy, findLevel } from '../../src/logic/folder-hierarchy.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../src/logic/pairing.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

/** `count` JPEGs in the folder, numbered from `from`. */
function photos(folder: string, count: number, from: number): ListingEntry[] {
	return Array.from({ length: count }, (_, index) => listingEntry(from + index, `${folder}/IMG_${index}.JPG`))
}

/** A deferred listing the test answers or fails. */
function deferred() {
	let answer: (entries: ListingEntry[]) => void = () => undefined
	let fail: (error: Error) => void = () => undefined
	const promise = new Promise<Awaited<ReturnType<ListEntries>>>((resolve, reject) => {
		answer = (entries) => resolve({ entries, truncated: false, total: entries.length, folders: [] })
		fail = reject
	})
	return { promise, answer, fail }
}

/** The flow over /Photos with folders a, b and c, each listing answered by the test. */
function flow(sizes: readonly number[] = [10, 10, 10]) {
	const tree = buildHierarchy(['/Photos'], sizes.map((photos, index) => row({ fileId: index + 1, path: `/Photos/${'abc'[index]}`, photos })))
	const listings = new Map<string, ReturnType<typeof deferred>>()
	const listEntries = vi.fn<ListEntries>((path) => {
		const listing = deferred()
		listings.set(path, listing)
		return listing.promise
	})
	const appended: { entries: readonly ListingEntry[], access: ListedAccess }[] = []
	const sectioned = ref(false)
	const opened: unknown[] = []
	const sections = useSubtreeSections({
		listEntries,
		pairing: () => DEFAULT_PAIRING_SETTINGS,
		compareNames: compare,
		sectioned: () => sectioned.value,
		stop: () => opened.push('stopped'),
		openEmpty: (set) => {
			opened.push(set)
			sectioned.value = true
		},
		append: (entries, access) => appended.push({ entries, access }),
	})
	return { sections, open: () => sections.open(findLevel(tree, '/Photos')!), listings, listEntries, appended, sectioned, opened, settle: flushPromises }
}

const states = (sections: ReturnType<typeof flow>['sections']) => sections.sections.value.map((section) => `${section.row.path} ${section.state}`)

describe('useSubtreeSections', () => {
	// spec: BROWSE-005.1
	it('stops another opening, opens the subtree empty with one waiting section per folder and lists nothing yet', () => {
		const { sections, open, opened, listEntries } = flow()

		open()

		expect(opened).toEqual(['stopped', { paths: ['/Photos'], subfolders: true }])
		expect(states(sections)).toEqual(['/Photos/a waiting', '/Photos/b waiting', '/Photos/c waiting'])
		expect(listEntries).not.toHaveBeenCalled()
	})

	// spec: BROWSE-005.2
	it('lists the nearest sections, two at a time and each folder alone, and the next once one is listed', async () => {
		const { sections, open, listings, listEntries, appended, settle } = flow()
		open()

		sections.near(['/Photos/c', '/Photos/b', '/Photos/a'])

		expect(listEntries.mock.calls.map(([path, subfolders]) => [path, subfolders])).toEqual([['/Photos/c', false], ['/Photos/b', false]])
		expect(states(sections)).toEqual(['/Photos/a waiting', '/Photos/b listing', '/Photos/c listing'])

		listings.get('/Photos/c')!.answer(photos('/Photos/c', 2, 100))
		await settle()

		expect(appended.map(({ entries }) => entries.map((entry) => entry.fileId))).toEqual([[100, 101]])
		expect(states(sections)).toEqual(['/Photos/a listing', '/Photos/b listing', '/Photos/c listed'])
	})

	// spec: BROWSE-005.4
	it('applies the picture limit to each folder, so three folders of 15,000 photos show 45,000 without a cut', async () => {
		const { sections, open, listings, appended, settle } = flow([15_000, 15_000, 15_000])
		open()
		sections.near(['/Photos/a', '/Photos/b', '/Photos/c'])

		listings.get('/Photos/a')!.answer(photos('/Photos/a', 15_000, 0))
		listings.get('/Photos/b')!.answer(photos('/Photos/b', 15_000, 20_000))
		await settle()
		listings.get('/Photos/c')!.answer(photos('/Photos/c', 15_000, 40_000))
		await settle()

		expect(appended.reduce((sum, { entries }) => sum + entries.length, 0)).toBe(45_000)
		expect(appended.map(({ access }) => access.omitted)).toEqual([undefined, undefined, undefined])
	})

	// spec: BROWSE-005.8
	it('marks a failed section alone and lists it again on Try again', async () => {
		const { sections, open, listings, appended, settle } = flow()
		open()
		sections.near(['/Photos/a', '/Photos/b'])

		listings.get('/Photos/a')!.fail(new Error('500'))
		listings.get('/Photos/b')!.answer(photos('/Photos/b', 1, 1))
		await settle()

		expect(states(sections)).toEqual(['/Photos/a failed', '/Photos/b listed', '/Photos/c waiting'])
		expect(appended).toHaveLength(1)

		sections.retry('/Photos/a')

		expect(states(sections)).toEqual(['/Photos/a listing', '/Photos/b listed', '/Photos/c waiting'])
	})

	it('drops the sections and a late listing once another cull opens', async () => {
		const { sections, open, listings, appended, sectioned, settle } = flow()
		open()
		sections.near(['/Photos/a'])
		await nextTick()

		sectioned.value = false
		await nextTick()
		listings.get('/Photos/a')!.answer(photos('/Photos/a', 1, 1))
		await settle()

		expect(sections.sections.value).toEqual([])
		expect(appended).toEqual([])
		expect(listings.get('/Photos/a')).toBeDefined()
	})
})
