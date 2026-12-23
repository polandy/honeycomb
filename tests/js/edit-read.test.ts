// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { KnownSidecar, SidecarLookupAnswer } from '../../src/logic/sidecar-sync.ts'

import { describe, expect, it, vi } from 'vitest'
import { neutral } from '../../src/logic/edit/schema.ts'
import { readPictureEdit } from '../../src/sidecars/edit-read.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { read, xmp } from './logic/sidecar-answers.ts'
import { fixtureBytes } from './logic/xmp/xmp-builders.ts'

const NEF = listingEntry(1, '/P/IMG_0001.NEF')
const JPG = listingEntry(2, '/P/IMG_0001.JPG')
const PAIR = pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 100 }), listingEntry(12, '/P/IMG_0001.JPG.xmp', { mtime: 100 }))
const RENDERED = { kind: 'rendered' } as const
const SIZE = { width: 6000, height: 4000 }
const NEUTRAL = { read: { settings: neutral(RENDERED), foreign: [], invalid: [] } }

const exposed = (exposure: string, mtime?: number) => read(xmp({ 'crs:Exposure2012': exposure }), mtime)
function own(members: number[], fileId: number, exposure: string | null, mtime = 0): KnownSidecar {
	return {
		members,
		fileId,
		saved: exposure === null ? null : { etag: 's', size: 1, mtime, bytes: xmp({ 'crs:Exposure2012': exposure }) },
	}
}

/** Reads the picture's edit over the lookup answers by file id, and records the lookups and the log. */
async function run(picture: Picture<ListingEntry>, answers: Record<number, SidecarLookupAnswer>, known = new Map<string, KnownSidecar>(), orientation = 1) {
	const lookups: number[][] = []
	const log = { warn: vi.fn(), error: vi.fn() }
	const lookup = async (fileIds: readonly number[]) => {
		lookups.push([...fileIds])
		return fileIds.map((fileId) => answers[fileId]!)
	}
	const answer = await readPictureEdit(picture, { size: SIZE, source: RENDERED, orientation }, () => known, lookup, log)
	return { answer, lookups, log, exposure: 'read' in answer ? answer.read.settings.values.exposure : answer.failed }
}

const UNREAD: readonly (readonly [string, SidecarLookupAnswer, string])[] = [
	['is not permitted', { result: 'notPermitted' }, 'notPermitted'],
	['is locked', { result: 'locked' }, 'locked'],
	['is refused', read(fixtureBytes('refused/doctype.xmp'), 100), 'doctype'],
]

describe('readPictureEdit', () => {
	// spec: XMP-003.59
	it.each([
		['the newer JPEG sidecar', 100, 200, 2],
		['the newer RAW sidecar', 200, 100, 1],
		['the RAW sidecar on a tie', 100, 100, 1],
	])('takes the edit of %s', async (_name, raw, jpeg, exposure) => {
		const result = await run(PAIR, { 11: exposed('+1.00', raw), 12: exposed('+2.00', jpeg) })

		expect(result.exposure).toBe(exposure)
		expect(result.lookups).toEqual([[11, 12]])
	})

	// spec: XMP-003.59
	it('reads a picture without sidecars as neutral, without a request', async () => {
		const { answer, lookups } = await run(pictureOf(NEF, JPG), {})

		expect(answer).toEqual(NEUTRAL)
		expect(lookups).toEqual([])
	})

	it('reads a sidecar without settings as neutral', async () => {
		expect((await run(PAIR, { 11: read(xmp({ 'xmp:Rating': '3' })), 12: read(xmp({ 'xmp:Rating': '3' })) })).answer).toEqual(NEUTRAL)
	})

	// spec: XMP-003.59
	it('takes the bytes honeycomb saved in this visit, also of a sidecar it created, before the listed ones', async () => {
		const known = new Map([['/P/IMG_0001.NEF.xmp', own([1], 11, '+3.00', 300)]])
		const created = new Map([['/P/IMG_0001.JPG.xmp', own([2], 30, '+4.00', 300)]])

		expect(await run(PAIR, { 12: exposed('+2.00', 200) }, known)).toMatchObject({ exposure: 3, lookups: [[12]] })
		expect(await run(pictureOf(JPG), {}, created)).toMatchObject({ exposure: 4, lookups: [] })
	})

	it('takes the bytes a save stored while the lookup ran', async () => {
		const known = new Map<string, KnownSidecar>()
		const lookup = async () => {
			known.set('/P/IMG_0001.JPG.xmp', own([2], 12, '+3.00', 300))
			return [exposed('+1.00', 100)]
		}
		const picture = pictureOf(JPG, listingEntry(12, '/P/IMG_0001.JPG.xmp', { mtime: 100 }))

		const answer = await readPictureEdit(picture, { size: SIZE, source: RENDERED, orientation: 1 }, () => new Map(known), lookup, { warn: vi.fn(), error: vi.fn() })

		expect('read' in answer && answer.read.settings.values.exposure).toBe(3)
	})

	// spec: XMP-003.59
	it.each(UNREAD)('fails, never neutral or an older edit, when the newest sidecar %s', async (_name, newest, reason) => {
		expect((await run(PAIR, { 11: newest, 12: exposed('+2.00', 50) })).answer).toEqual({ failed: reason })
	})

	it('reads the newest sidecar when only an older one cannot be read', async () => {
		expect((await run(PAIR, { 11: { result: 'locked' }, 12: exposed('+2.00', 200) })).exposure).toBe(2)
		expect((await run(PAIR, { 11: read(fixtureBytes('refused/doctype.xmp'), 50), 12: exposed('+2.00', 200) })).exposure).toBe(2)
	})

	it('fails when a sidecar honeycomb created cannot be read again, as it may be the newest', async () => {
		const created = new Map([['/P/IMG_0001.JPG.xmp', own([2], 30, null)]])
		const picture = pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 100 }))

		expect((await run(picture, { 11: exposed('+1.00', 100), 30: { result: 'locked' } }, created)).answer).toEqual({ failed: 'locked' })
	})

	// spec: XMP-003.59
	it('fails as unreachable and logs it when the request fails', async () => {
		const log = { warn: vi.fn(), error: vi.fn() }
		const error = new Error('offline')

		const answer = await readPictureEdit(PAIR, { size: SIZE, source: RENDERED, orientation: 1 }, () => new Map(), () => Promise.reject(error), log)

		expect(answer).toEqual({ failed: 'unreachable' })
		expect(log.error.mock.calls).toEqual([['Could not look up the sidecars to read the edit', { error }]])
	})

	// spec: EDIT-001.1
	it('logs the unreadable properties once and treats them as absent; a clean read logs nothing', async () => {
		const bytes = xmp({ 'crs:Exposure2012': 'bright', 'crs:Contrast2012': 'low', 'crs:Shadows2012': '-12' })

		const { answer, log } = await run(PAIR, { 11: read(bytes, 200), 12: read(bytes, 100) })
		const clean = await run(PAIR, { 11: exposed('+1.00'), 12: exposed('+1.00') })

		expect('read' in answer && answer.read.settings.values).toMatchObject({ exposure: 0, contrast: 0, shadows: -12 })
		expect(log.warn.mock.calls).toEqual([['A sidecar holds edit settings that cannot be read; they count as not set', { fileIds: [1, 2], properties: ['crs:Exposure2012', 'crs:Contrast2012'] }]])
		expect(clean.log.warn.mock.calls).toEqual([])
	})

	// spec: XMP-001.40
	it('turns the crop to the photo as shown', async () => {
		const bytes = xmp({ 'crs:HasCrop': 'True', 'crs:CropLeft': '0', 'crs:CropTop': '0', 'crs:CropRight': '0.5', 'crs:CropBottom': '1' })

		const { answer } = await run(PAIR, { 11: read(bytes), 12: read(bytes) }, new Map(), 6)

		expect('read' in answer && answer.read.settings.crop).toEqual({ cx: 0, cy: -1500, w: 4000, h: 3000, angle: 0 })
	})
})
