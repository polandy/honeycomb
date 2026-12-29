// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../src/logic/pairing.ts'
import { ENTRIES, SET } from './app-cull.ts'
import { cullWith } from './cull-sidecars-fake.ts'
import { listingEntry } from './logic/listing-entries.ts'

/** The result IMG_5 in `/Found`, a JPEG and its RAW, with the flag row `flag` on its JPEG. */
function result(flag: ListingEntry['flag'] = null): Picture<ListingEntry> {
	const row = flag === null ? {} : { flag, keepRaw: false, flagUpdated: 5 }
	return pairPictures([listingEntry(20, '/Found/IMG_5.JPG', row), listingEntry(21, '/Found/IMG_5.CR3', { mime: 'image/x-dcraw' })], DEFAULT_PAIRING_SETTINGS)[0]!
}

/** The access of `/Found` with the permission bits. */
const found = (permissions: number) => ({ folders: [{ path: '/Found', permissions }] })

describe('useCull: deciding search results', () => {
	// spec: SEARCH-005.1, SEARCH-005.2
	it('saves a result\'s flag to both members\' rows and undoes it like a listed photo', async () => {
		const { cull, flags } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(31))
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture])
		cull.undo()
		await flushPromises()

		expect(flags.saves).toMatchObject([
			[20, 21].map((fileId) => ({ fileId, flag: 'picked' })),
			[20, 21].map((fileId) => ({ fileId, flag: 'unflagged' })),
		])
		expect(cull.decisionOf(picture).flag).toBe('unflagged')
	})

	// spec: STATS-001.94
	it('counts a result\'s rejection as one decision', async () => {
		const { cull, flags } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(31))
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture])
		await flushPromises()

		expect(flags.saves.flat().map((item) => [item.fileId, item.counts ?? null])).toEqual([[20, { pictures_decided: 1, pictures_rejected: 1 }], [21, null]])
	})

	// spec: SEARCH-005.3
	it('writes a result\'s rating to its sidecars', async () => {
		const { cull, writes } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(31))
		await flushPromises()

		cull.decide({ kind: 'rating', rating: 3 }, [picture])
		await flushPromises()

		expect(writes.map((write) => write.map(({ name, decision, fields }) => [name, decision.rating, fields]))).toEqual([[['IMG_5', 3, ['rating']]]])
	})

	// spec: SEARCH-005.4
	it('locks a result in a read-only folder and decides nothing on it', async () => {
		const { cull, flags } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(1))
		await flushPromises()

		expect(cull.writabilityOf(picture)).toBe('readOnly')
		expect(cull.decide({ kind: 'flag', flag: 'rejected' }, [picture])).toBeNull()
		expect(flags.saves).toEqual([])
	})

	// spec: SEARCH-005.1
	it('shows a result\'s flag row and reads its sidecars once', async () => {
		const { cull, reads } = cullWith()
		cull.open(SET, ENTRIES)
		await flushPromises()
		const picture = result('rejected')

		cull.adopt([picture], found(31))
		cull.adopt([result('rejected')], found(31))
		await flushPromises()

		expect(cull.decisionOf(picture).flag).toBe('rejected')
		expect(reads.filter((names) => names.includes('IMG_5'))).toEqual([['IMG_5']])
	})

	// spec: SEARCH-005.8
	it('keeps a result\'s decision when a folder opens', async () => {
		const { cull } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(31))
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 4 }, [picture])

		cull.open(SET, ENTRIES)
		await flushPromises()

		expect(cull.decisionOf(picture).rating).toBe(4)
		expect(cull.writabilityOf(picture)).toBe('writable')
	})

	// spec: SEARCH-005.8
	it('reads a result\'s sidecars again when a folder opens before they were read, and keeps its tags', async () => {
		const { cull, reads } = cullWith({ takenOver: Promise.resolve(new Map([['IMG_5', { ...UNDECIDED, rating: 2 }]])), tagsTakenOver: new Map([['IMG_5', ['Holiday']]]) })
		const picture = result()
		cull.adopt([picture], found(31))

		cull.open(SET, ENTRIES)
		await flushPromises()
		cull.open(SET, ENTRIES)

		expect(reads.filter((names) => names.includes('IMG_5'))).toEqual([['IMG_5'], ['IMG_5']])
		expect([cull.decisionOf(picture).rating, cull.tags.tagsOf(picture)]).toEqual([2, ['Holiday']])
	})

	// spec: DECISIONS-002.23
	it('leaves the open cull\'s progress, which the resume position follows, as it was', async () => {
		const { cull } = cullWith()
		cull.open(SET, ENTRIES)
		const picture = result()
		cull.adopt([picture], found(31))
		await flushPromises()
		const before = cull.progress.value

		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture])

		expect(cull.progress.value).toEqual(before)
		expect(cull.pictures.value).not.toContain(picture)
	})
})
