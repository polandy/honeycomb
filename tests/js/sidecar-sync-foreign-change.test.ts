// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { SidecarSaveAnswer } from '../../src/logic/sidecar-sync.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { CANONICAL_TIME, packetOf, textOf } from './logic/xmp/xmp-builders.ts'

const rated = (rating: number) => serializeXmp(packetOf({ 'xmp:Rating': String(rating) }), CANONICAL_TIME)
const sidecarId = (id: number) => id + 100

/** A sync over a server that holds one sidecar per file id and refuses a save over another ETag. */
function serverSync(...ids: number[]) {
	const files = new Map(ids.map((id) => [sidecarId(id), { etag: `e-${id}`, bytes: rated(0) }]))
	const lookups: number[][] = []
	const gate = { current: Promise.resolve() }
	let version = 0
	const sidecars = useSidecarSync({
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupSidecars: async (fileIds) => {
			lookups.push([...fileIds])
			await gate.current
			return fileIds.map((fileId) => {
				const file = files.get(fileId)!
				return { result: 'read', bytes: file.bytes, etag: file.etag, size: file.bytes.length, mtime: 1 }
			})
		},
		lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
		saveSidecars: async (items) => items.map((item): SidecarSaveAnswer => {
			if (!('fileId' in item)) {
				throw new Error('No sidecar is created here')
			}
			if (files.get(item.fileId)!.etag !== item.etag) {
				return { result: 'changed' }
			}
			const etag = `own-${++version}`
			files.set(item.fileId, { etag, bytes: item.bytes })
			return { result: 'saved', fileId: item.fileId, etag, size: item.bytes.length, mtime: 1 }
		}),
	}, () => CANONICAL_TIME, () => undefined)
	/** The picture as a listing made now names it. */
	const listed = (id: number): Picture<ListingEntry> => pictureOf(listingEntry(id, `/P/S${id}.JPG`), listingEntry(sidecarId(id), `/P/S${id}.JPG.xmp`, { etag: files.get(sidecarId(id))!.etag }))
	const rate = (pictures: Picture<ListingEntry>[], rating: number) => sidecars.write(pictures, () => ({ ...UNDECIDED, rating }), ['rating'])
	const ratingOf = (id: number) => textOf(readXmp(files.get(sidecarId(id))!.bytes), 'xmp:Rating')
	const changeElsewhere = (id: number, rating: number) => files.set(sidecarId(id), { etag: `other-${++version}`, bytes: rated(rating) })
	return { sidecars, lookups, gate, listed, rate, ratingOf, changeElsewhere }
}

describe('useSidecarSync: a sidecar another program changed after honeycomb saved it', () => {
	// spec: XMP-003.60
	it('writes the same rating again over the other program\'s', async () => {
		const { sidecars, listed, rate, ratingOf, changeElsewhere } = serverSync(1)
		await rate([listed(1)], 3)
		changeElsewhere(1, 5)
		const { decided } = await sidecars.read([listed(1)])
		expect(decided.map(({ decision }) => decision.rating)).toEqual([5])

		await expect(rate([listed(1)], 3)).resolves.toEqual({ written: 1, failed: [] })

		expect(ratingOf(1)).toBe('3')
	})

	// spec: XMP-003.60
	it('keeps the saved bytes for a listing made before or after its own save', async () => {
		const { sidecars, lookups, listed, rate, ratingOf } = serverSync(1)
		const before = listed(1)
		await rate([before], 3)
		await sidecars.read([before])
		expect(sidecars.writesWithoutRead(before)).toBe(true)
		await sidecars.read([listed(1)])
		expect(sidecars.writesWithoutRead(listed(1))).toBe(true)
		const asked = lookups.length

		await rate([listed(1)], 4)

		expect(lookups).toHaveLength(asked)
		expect(ratingOf(1)).toBe('4')
	})

	// spec: XMP-003.60
	it('reads the sidecar again when the visit finds the change while a write is on its way', async () => {
		const { sidecars, lookups, gate, listed, rate, ratingOf, changeElsewhere } = serverSync(1, 2)
		await rate([listed(1)], 3)
		let open = () => {}
		gate.current = new Promise((resolve) => {
			open = resolve
		})
		const stale = listed(1)
		const writing = rate([stale, listed(2)], 3)
		await flushPromises()
		expect(lookups.at(-1)).toEqual([sidecarId(2)])

		changeElsewhere(1, 5)
		const reading = sidecars.read([listed(1)])
		open()
		await reading

		await expect(writing).resolves.toEqual({ written: 2, failed: [] })
		expect([ratingOf(1), ratingOf(2)]).toEqual(['3', '3'])
	})
})
