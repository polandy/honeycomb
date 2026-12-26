// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { sidecarRow } from '../../src/logic/xmp-cache.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { logger } from '../../src/shared/logger.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { CANONICAL_TIME, packetOf } from './logic/xmp/xmp-builders.ts'

const RATED_5 = serializeXmp(packetOf({ 'xmp:Rating': '5' }), CANONICAL_TIME)
const EDITED = serializeXmp(packetOf({ 'xmp:Rating': '5', 'crs:HasSettings': 'True', 'crs:Exposure2012': '+0.65' }), CANONICAL_TIME)
const EDIT = '{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}'
/** How far a sidecar's file id lies from its JPEG's. */
const SIDECAR = 100_000

const plain = (id: number) => pictureOf(listingEntry(id, `/P/S${id}.JPG`))
const withSidecar = (id: number): Picture<ListingEntry> => pictureOf(listingEntry(id, `/P/S${id}.JPG`), listingEntry(SIDECAR + id, `/P/S${id}.JPG.xmp`))
const many = (count: number, from: number, of: (id: number) => Picture<ListingEntry>) => Array.from({ length: count }, (_, index) => of(from + index))
/** The sidecar row of picture `id` as reader 3 stored it: its decision, without the edit. */
const rowBefore = (id: number): XmpCacheRow => ({ ...sidecarRow(SIDECAR + id, `etag-${SIDECAR + id}`, RATED_5), reader: 3 })

/** One read request, held until `answer` or `fail`. */
interface Held {
	readonly kind: 'sidecar' | 'embedded'
	readonly ids: readonly number[]
	readonly answer: () => void
	readonly fail: () => void
}

/** A sync over the `cached` rows whose file reads, and row saves while `holdSaves`, wait to be answered. */
function heldSync(cached: readonly XmpCacheRow[] = [], holdSaves = false) {
	const cache = new Map(cached.map((row) => [row.fileId, row]))
	const reads: Held[] = []
	const stored: number[][] = []
	const saves: (() => void)[] = []
	const held = <T>(kind: Held['kind'], ids: readonly number[], of: (id: number) => T) => new Promise<T[]>((resolve, reject) => {
		reads.push({ kind, ids, answer: () => resolve(ids.map(of)), fail: () => reject(new Error('offline')) })
	})
	const sidecars = useSidecarSync({
		// A fresh copy each time, as the server's JSON is.
		lookupXmpCache: async (ids) => ids.flatMap((id) => (cache.has(id) ? [{ ...cache.get(id)! }] : [])),
		saveXmpCache: async (rows) => {
			stored.push(rows.map(({ fileId }) => fileId))
			if (holdSaves) {
				await new Promise<void>((resolve) => saves.push(resolve))
			}
		},
		lookupSidecars: (ids) => held('sidecar', ids, (id) => ({ result: 'read' as const, bytes: EDITED, etag: `etag-${id}`, size: EDITED.length, mtime: 1 })),
		lookupEmbeddedXmp: (ids) => held('embedded', ids, () => ({ result: 'none' as const })),
		saveSidecars: async (items) => items.map((item) => ({ result: 'saved', fileId: 'fileId' in item ? item.fileId : 0, etag: 'saved', size: 1, mtime: 1 })),
	}, () => CANONICAL_TIME, () => undefined)
	return { sidecars, reads, stored, saves }
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('useSidecarSync: the order of the reads', () => {
	// spec: XMP-006.16
	it('reads three batches of sidecars and embedded XMP side by side, and every file once', async () => {
		const { sidecars, reads } = heldSync()
		let done = false
		const read = sidecars.read([...many(2001, 1, withSidecar), ...many(1001, 5001, plain)]).then(() => (done = true))
		await flushPromises()
		expect(reads.map(({ kind, ids }) => [kind, ids.length])).toEqual([['sidecar', 1000], ['sidecar', 1000], ['sidecar', 1]])

		reads[1]!.answer()
		await flushPromises()
		expect(reads.map(({ kind }) => kind)).toEqual(['sidecar', 'sidecar', 'sidecar', 'embedded'])

		reads[0]!.answer()
		await flushPromises()
		expect(reads).toHaveLength(5)
		reads.slice(2).forEach(({ answer }) => answer())
		await flushPromises()
		await read

		expect(done).toBe(true)
		const asked = reads.flatMap(({ ids }) => ids)
		expect(asked).toHaveLength(3002)
		expect(new Set(asked).size).toBe(3002)
	})

	// spec: XMP-006.16
	it('stores a batch while the others are still read', async () => {
		const { sidecars, reads, stored } = heldSync()
		const read = sidecars.read(many(1001, 1, withSidecar))
		await flushPromises()

		reads[1]!.answer()
		await flushPromises()
		expect(stored).toEqual([[SIDECAR + 1001]])

		reads[0]!.answer()
		await read
		await flushPromises()
		expect(stored.map((ids) => ids.length)).toEqual([1, 1000])
	})

	// spec: XMP-006.16
	it('answers without waiting for the rows to be stored, and stores one batch after another', async () => {
		const { sidecars, reads, stored, saves } = heldSync([], true)
		const read = sidecars.read(many(1001, 1, withSidecar))
		await flushPromises()
		reads.forEach(({ answer }) => answer())

		expect((await read).decided).toHaveLength(1001)
		await flushPromises()
		expect(stored).toHaveLength(1)

		saves[0]!()
		await flushPromises()
		expect(stored).toHaveLength(2)
	})

	// spec: XMP-006.16
	it('shows the other batches when one could not be read', async () => {
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const { sidecars, reads } = heldSync()
		const read = sidecars.read(many(1001, 1, withSidecar))
		await flushPromises()
		reads[0]!.fail()
		reads[1]!.answer()

		expect((await read).decided.map(({ picture }) => picture.baseName)).toEqual(['S1001'])
		expect(warn).toHaveBeenCalledWith('Could not look up the sidecars; their pictures show what the cache holds', expect.anything())
	})
})

describe('useSidecarSync: rows without the edit', () => {
	// spec: XMP-006.15
	it('answers with the decision of the row and reads the sidecar behind it for the edit', async () => {
		const { sidecars, reads, stored } = heldSync([rowBefore(1)])

		const { decided } = await sidecars.read([withSidecar(1)])
		expect(decided).toEqual([{ picture: withSidecar(1), decision: { ...UNDECIDED, rating: 5 } }])
		expect(reads.map(({ kind, ids }) => [kind, ids])).toEqual([['sidecar', [SIDECAR + 1]]])
		expect(sidecars.rows.value.get(SIDECAR + 1)?.edit).toBeNull()

		reads[0]!.answer()
		await flushPromises()
		expect(sidecars.rows.value.get(SIDECAR + 1)).toMatchObject({ edit: EDIT, reader: 4 })
		expect(stored).toEqual([[SIDECAR + 1]])
	})

	// spec: XMP-006.15
	it('starts them only after the sidecars the decisions wait for', async () => {
		const { sidecars, reads } = heldSync([rowBefore(1)])
		const read = sidecars.read([withSidecar(1), withSidecar(2)])
		await flushPromises()
		expect(reads.map(({ ids }) => ids)).toEqual([[SIDECAR + 2]])

		reads[0]!.answer()
		await read
		expect(reads.map(({ ids }) => ids)).toEqual([[SIDECAR + 2], [SIDECAR + 1]])
	})

	// spec: XMP-006.15
	it('reads them once while a second read of the picture comes, and again after a failure', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const { sidecars, reads } = heldSync([rowBefore(1)])
		await sidecars.read([withSidecar(1)])
		await sidecars.read([withSidecar(1)])
		expect(reads).toHaveLength(1)

		reads[0]!.fail()
		await flushPromises()
		expect(sidecars.rows.value.get(SIDECAR + 1)).toEqual(rowBefore(1))

		await sidecars.read([withSidecar(1)])
		expect(reads).toHaveLength(2)
	})

	// spec: XMP-006.15
	it('shows and stores the edit after a second read of the picture came meanwhile', async () => {
		const { sidecars, reads, stored } = heldSync([rowBefore(1)])
		await sidecars.read([withSidecar(1)])
		await sidecars.read([withSidecar(1)])
		expect(reads).toHaveLength(1)

		reads[0]!.answer()
		await flushPromises()

		expect(sidecars.rows.value.get(SIDECAR + 1)).toMatchObject({ edit: EDIT, reader: 4 })
		expect(stored).toEqual([[SIDECAR + 1]])
	})

	// spec: XMP-006.15
	it('keeps an edit already shown when a second read still finds the old row', async () => {
		const { sidecars, reads } = heldSync(many(1001, 1, withSidecar).map((_, index) => rowBefore(index + 1)))
		await sidecars.read(many(1001, 1, withSidecar))
		reads[0]!.answer()
		await flushPromises()

		await sidecars.read([withSidecar(1)])

		expect(reads).toHaveLength(2)
		expect(sidecars.rows.value.get(SIDECAR + 1)).toMatchObject({ edit: EDIT, reader: 4 })
	})

	// spec: XMP-006.10
	it('never stores a read row after the row of a later save of the same sidecar', async () => {
		const { sidecars, reads, stored, saves } = heldSync([], true)
		const read = sidecars.read(many(1001, 1, withSidecar))
		await flushPromises()
		reads[1]!.answer()
		await flushPromises()
		reads[0]!.answer()
		await read
		const write = sidecars.write([withSidecar(1)], () => ({ ...UNDECIDED, rating: 2 }))
		await flushPromises()
		reads[2]!.answer()
		await flushPromises()
		expect(stored).toEqual([[SIDECAR + 1001], [SIDECAR + 1]])

		saves.forEach((answer) => answer())
		await write
		await flushPromises()

		expect(stored).toHaveLength(3)
		expect(stored[2]).toHaveLength(999)
		expect(stored[2]).not.toContain(SIDECAR + 1)
	})

	// spec: XMP-006.15
	it('leaves the row of a sidecar saved meanwhile as saved', async () => {
		const { sidecars, reads, stored } = heldSync([rowBefore(1)])
		await sidecars.read([withSidecar(1)])
		const write = sidecars.write([withSidecar(1)], () => ({ ...UNDECIDED, rating: 2 }))
		await flushPromises()
		reads[1]!.answer()
		await write
		expect(stored).toEqual([[SIDECAR + 1]])

		reads[0]!.answer()
		await flushPromises()

		expect(sidecars.rows.value.get(SIDECAR + 1)).toMatchObject({ etag: 'saved', rating: 2 })
		expect(stored).toHaveLength(1)
	})
})
