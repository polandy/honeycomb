// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import { describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { displayTurn } from '../../src/logic/orientation.ts'
import { XMP_READER } from '../../src/logic/xmp-cache.ts'
import { useRotation } from '../../src/sidecars/rotation-flow.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

const JPEG = listingEntry(2, '/P/IMG_0001.JPG', { orientation: 6 })
const SIDECAR = listingEntry(11, '/P/IMG_0001.JPG.xmp')
const PICTURE = pictureOf(JPEG, SIDECAR)
const OTHER = pictureOf(listingEntry(3, '/P/IMG_0002.JPG'))

/** A cache row of the sidecar stating the orientation. */
function row(orientation: number | null): XmpCacheRow {
	return { fileId: 11, kind: 'sidecar', etag: 'e', reader: XMP_READER, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, edit: null, orientation, tags: null }
}

/** A rotation over the rows whose writes answer as `answer` says. */
function rotation(rows: XmpCacheRow[] = [], answer: () => Promise<{ written: number, failed: never[] }> = async () => ({ written: 1, failed: [] })) {
	const known = shallowRef<ReadonlyMap<number, XmpCacheRow>>(new Map(rows.map((each) => [each.fileId, each])))
	const writes: number[] = []
	const flow = useRotation(known, async (pictures: readonly Picture<ListingEntry>[], orientationOf) => {
		writes.push(...pictures.map(orientationOf))
		return answer()
	}, (picture) => picture)
	return { flow, known, writes }
}

describe('useRotation', () => {
	// spec: LOUPE-004.2
	it('shows no turn for a picture whose sidecar states none', () => {
		expect(rotation().flow.turnOf(PICTURE)).toEqual({ css: '', swapsAxes: false })
	})

	// spec: LOUPE-004.2
	it('turns a picture by the difference of the sidecar\'s orientation to the file\'s own', () => {
		expect(rotation([row(3)]).flow.turnOf(PICTURE)).toEqual({ css: 'matrix(0, 1, -1, 0, 0, 0)', swapsAxes: true })
		expect(rotation([row(6)]).flow.turnOf(PICTURE)).toEqual({ css: '', swapsAxes: false })
	})

	// spec: LOUPE-004.4
	it('turns at once and writes the new orientation, composed with the file\'s own', async () => {
		const { flow, writes } = rotation()

		const writing = flow.rotate(PICTURE, 'right')

		expect(flow.turnOf(PICTURE).css).toBe('matrix(0, 1, -1, 0, 0, 0)')
		expect(flow.pending.value).toBe(1)
		await writing
		expect(writes).toEqual([3])
		expect(flow.pending.value).toBe(0)
	})

	// spec: LOUPE-004.4
	it('turns the picture acted on and no other', async () => {
		const { flow } = rotation()

		await flow.rotate(PICTURE, 'left')

		expect(flow.turnOf(OTHER)).toEqual({ css: '', swapsAxes: false })
	})

	// spec: LOUPE-004.4
	it('takes two quick turns together, the second from the first', async () => {
		const { flow, writes } = rotation()

		await Promise.all([flow.rotate(PICTURE, 'right'), flow.rotate(PICTURE, 'right')])

		expect(writes).toEqual([3, 8])
	})

	// spec: LOUPE-004.4
	it('takes the turn back when the write fails', async () => {
		const { flow } = rotation([], async () => {
			throw new Error('offline')
		})
		const failed = vi.fn()

		await flow.rotate(PICTURE, 'right').catch(failed)

		expect(flow.turnOf(PICTURE)).toEqual({ css: '', swapsAxes: false })
		expect(flow.pending.value).toBe(0)
	})

	// spec: LOUPE-004.4
	it('falls back to the orientation last written when a later turn fails', async () => {
		const answers = [{ written: 1, failed: [] }, { written: 0, failed: [{ path: '/P/IMG_0001.JPG.xmp' } as never] }]
		const { flow } = rotation([], async () => answers.shift() as never)

		await Promise.all([flow.rotate(PICTURE, 'right'), flow.rotate(PICTURE, 'right')])

		expect(flow.turnOf(PICTURE)).toEqual(displayTurn(3, 6))
	})

	// spec: LOUPE-004.4
	it('shows the file\'s own orientation when the first turn fails and a second is in flight', async () => {
		const answers = [{ written: 0, failed: [{ path: '/P/IMG_0001.JPG.xmp' } as never] }, { written: 0, failed: [{ path: '/P/IMG_0001.JPG.xmp' } as never] }]
		const { flow } = rotation([], async () => answers.shift() as never)

		await Promise.all([flow.rotate(PICTURE, 'right'), flow.rotate(PICTURE, 'right')])

		expect(flow.turnOf(PICTURE).css).toBe('')
	})

	// spec: LOUPE-004.4
	it('takes the turn back when a sidecar could not be written', async () => {
		const { flow } = rotation([], async () => ({ written: 0, failed: [{ path: '/P/IMG_0001.JPG.xmp' } as never] }))

		await flow.rotate(PICTURE, 'right')

		expect(flow.turnOf(PICTURE).css).toBe('')
	})

	// spec: LOUPE-004.4, EDIT-001.12
	it('shows and writes an orientation it is given, and the next turn starts from it', async () => {
		const { flow, writes } = rotation()

		const writing = flow.set(PICTURE, 5)
		expect(flow.turnOf(PICTURE)).toEqual(displayTurn(5, 6))
		expect(flow.pending.value).toBe(1)
		const turning = flow.rotate(PICTURE, 'right')
		await Promise.all([writing, turning])

		expect(writes).toEqual([5, 2])
		expect(flow.pending.value).toBe(0)
	})

	// spec: LOUPE-004.4
	it('takes a given orientation back when a sidecar could not be written', async () => {
		const { flow } = rotation([row(3)], async () => ({ written: 0, failed: [{ path: '/P/IMG_0001.JPG.xmp' } as never] }))

		await flow.set(PICTURE, 5)

		expect(flow.turnOf(PICTURE)).toEqual(displayTurn(3, 6))
	})

	// spec: LOUPE-004.2
	it('follows a sidecar read after the turn was written', async () => {
		const { flow, known } = rotation()

		await flow.rotate(PICTURE, 'right')
		known.value = new Map([[11, row(8)]])

		expect(flow.turnOf(PICTURE).css).toBe('matrix(-1, 0, 0, -1, 0, 0)')
	})

	// spec: EDIT-006.12
	it('hands the write of an undone turn on as read, and no other', async () => {
		const asked: (boolean | undefined)[] = []
		const flow = useRotation(shallowRef(new Map()), async (_pictures, _orientationOf, asRead) => {
			asked.push(asRead)
			return { written: 1, failed: [] }
		}, (picture) => picture)

		await flow.set(PICTURE, 6, true)
		await flow.rotate(PICTURE, 'right')

		expect(asked).toEqual([true, undefined])
	})
})
