// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSettings } from '../../src/logic/edit/schema.ts'
import type { SidecarFailure, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { EditWrite } from '../../src/logic/xmp/edit-merge.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { logger } from '../../src/shared/logger.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { CANONICAL_TIME, fixtureBytes, itemsOf, packetOf, textOf } from './logic/xmp/xmp-builders.ts'

const PAIR = pictureOf(listingEntry(1, '/P/IMG_0001.NEF'), listingEntry(2, '/P/IMG_0001.JPG'), listingEntry(11, '/P/IMG_0001.NEF.xmp'), listingEntry(12, '/P/IMG_0001.JPG.xmp'))
const LONE = pictureOf(listingEntry(3, '/P/B.JPG'), listingEntry(13, '/P/B.JPG.xmp'))
const BARE = pictureOf(listingEntry(4, '/P/C.JPG'))
const SIZE = { width: 6000, height: 4000 }
const RATED = serializeXmp(packetOf({ 'xmp:Rating': '3' }), CANONICAL_TIME)
const KIDS = { added: ['Kids'], removed: [] }

const editWrite = (settings: EditSettings | null): EditWrite => ({ settings, size: SIZE, source: { kind: 'rendered' }, orientation: 1 })
const exposed = (exposure: number) => () => editWrite({ values: { exposure }, grayscale: false, crop: null })
const idOf = (item: SidecarSaveItem) => ('fileId' in item ? item.fileId : item.path)
const exposureOf = (item: SidecarSaveItem) => textOf(readXmp(item.bytes), 'crs:Exposure2012')
const saved = (fileId: number, etag = `saved-${fileId}`): SidecarSaveAnswer => ({ result: 'saved', fileId, etag, size: 1, mtime: 2000 })

/** A `read` answer of the bytes under the ETag. */
const read = (bytes: Uint8Array, etag = 'e'): SidecarLookupAnswer => ({ result: 'read', bytes, etag, size: bytes.length, mtime: 1000 })

/** A sync that records its lookups, saves and reported failures; `answer` may throw for a failed request. */
function sync({ answer = (item) => saved('fileId' in item ? item.fileId : 30), lookup = (fileId) => read(RATED, `etag-${fileId}`) }: {
	answer?: (item: SidecarSaveItem, request: number) => SidecarSaveAnswer
	lookup?: (fileId: number, request: number) => SidecarLookupAnswer
} = {}) {
	const lookups: number[][] = []
	const saves: SidecarSaveItem[][] = []
	const reported: SidecarFailure[][] = []
	const sidecars = useSidecarSync({
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupSidecars: async (fileIds) => {
			lookups.push([...fileIds])
			return fileIds.map((fileId) => lookup(fileId, lookups.length))
		},
		lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
		saveSidecars: async (items) => {
			saves.push([...items])
			return items.map((item) => answer(item, saves.length))
		},
	}, () => CANONICAL_TIME, (failed) => reported.push(failed))
	return { sidecars, lookups, saves, reported }
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

describe('useSidecarSync: writeEdit', () => {
	// spec: EDIT-004.13
	it('answers what it did to each sidecar, one the server refused left out', async () => {
		const newer = serializeXmp(packetOf({ 'xmp:Rating': '5' }), CANONICAL_TIME)
		const { sidecars, saves } = sync({
			lookup: (_fileId, request) => (request === 1 ? read(RATED, 'old') : read(newer, 'new')),
			answer: (item, request) => ('fileId' in item && item.fileId === 11 ? { result: 'locked' } : request === 1 ? { result: 'changed' } : saved(12)),
		})

		const { traces } = await sidecars.writeEdit([PAIR, BARE], exposed(1))

		expect(saves).toHaveLength(2)
		expect(traces.get(PAIR)).toEqual([{ path: '/P/IMG_0001.JPG.xmp', before: newer, after: saves[1]![0]!.bytes }])
	})

	// spec: EDIT-004.13
	it('answers also what a request without an answer may have done', async () => {
		const { sidecars, saves } = sync({ answer: () => {
			throw new Error('offline')
		} })

		const { traces } = await sidecars.writeEdit([LONE], exposed(1))

		expect(traces.get(LONE)).toEqual([{ path: '/P/B.JPG.xmp', before: RATED, after: saves[0]![0]!.bytes, isUnsure: true }])
	})

	// spec: EDIT-001.6, XMP-003.58
	it('saves the edit into every sidecar of the picture in one request, and into no original', async () => {
		const { sidecars, saves } = sync()

		expect(await sidecars.writeEdit([PAIR], exposed(1))).toMatchObject({ written: 1, failed: [] })

		expect(saves.map((items) => items.map(idOf))).toEqual([[11, 12]])
		expect(saves[0]!.map(exposureOf)).toEqual(['+1.00', '+1.00'])
	})

	// spec: EDIT-001.11, EDIT-001.15
	it('resets an edit where a sidecar holds one and saves nothing for a picture without a sidecar', async () => {
		const { sidecars, saves } = sync()
		await sidecars.writeEdit([LONE], exposed(1))

		expect(await sidecars.writeEdit([LONE, BARE], () => editWrite(null))).toMatchObject({ written: 2, failed: [] })

		expect(saves.map((items) => items.map(idOf))).toEqual([[13], [13]])
		expect([exposureOf(saves[1]![0]!), textOf(readXmp(saves[1]![0]!.bytes), 'xmp:Rating')]).toEqual([undefined, '3'])
	})

	// spec: XMP-003.58
	it('writes a decision, a tag change and an edit waiting together as one save', async () => {
		const { sidecars, saves } = sync()

		await Promise.all([
			sidecars.writeEdit([LONE], exposed(1)),
			sidecars.write([LONE], () => ({ ...UNDECIDED, rating: 5 }), ['rating']),
			sidecars.writeTags([LONE], KIDS),
			sidecars.writeEdit([LONE], exposed(2)),
		])

		expect(saves.map((items) => items.map(idOf))).toEqual([[13]])
		const packet = readXmp(saves[0]![0]!.bytes)
		expect([textOf(packet, 'crs:Exposure2012'), textOf(packet, 'xmp:Rating'), itemsOf(packet, 'digiKam:TagsList')]).toEqual(['+2.00', '5', ['Kids']])
	})

	// spec: EDIT-001.14, XMP-003.58
	it.each(['notPermitted', 'locked', 'noSpace'] as const)('returns a sidecar the server answers %s for, writes the pair\'s other one and reports nothing itself', async (reason) => {
		const { sidecars, saves, reported } = sync({ answer: (item) => ('fileId' in item && item.fileId === 11 ? { result: reason } : saved(12)) })

		expect(await sidecars.writeEdit([PAIR], exposed(1))).toMatchObject({ written: 0, failed: [{ path: '/P/IMG_0001.NEF.xmp', picture: PAIR, reason }] })

		expect(saves.map((items) => items.map(idOf))).toEqual([[11, 12]])
		expect(sidecars.current(PAIR).sidecars.map(({ etag }) => etag)).toEqual(['etag-11', 'saved-12'])
		expect(reported).toEqual([])
	})

	// spec: EDIT-001.14
	it('merges the edit into the new bytes of a sidecar changed meanwhile and saves it once more', async () => {
		const newer = serializeXmp(packetOf({ 'xmp:Rating': '5', 'crs:HueAdjustmentRed': '+5' }), CANONICAL_TIME)
		const { sidecars, lookups, saves } = sync({ lookup: (_fileId, request) => (request === 1 ? read(RATED, 'old') : read(newer, 'new')), answer: (_item, request) => (request === 1 ? { result: 'changed' } : saved(13)) })

		expect(await sidecars.writeEdit([LONE], exposed(1))).toMatchObject({ written: 1, failed: [] })

		expect(lookups).toEqual([[13], [13]])
		expect(saves.map((items) => items.map((item) => ('etag' in item ? item.etag : null)))).toEqual([['old'], ['new']])
		const packet = readXmp(saves[1]![0]!.bytes)
		expect([textOf(packet, 'crs:Exposure2012'), textOf(packet, 'xmp:Rating'), textOf(packet, 'crs:HueAdjustmentRed')]).toEqual(['+1.00', '5', '+5'])
	})

	// spec: EDIT-001.14
	it('reports a sidecar that changed a second time as changed', async () => {
		const { sidecars, saves, reported } = sync({ answer: () => ({ result: 'changed' }) })

		expect(await sidecars.writeEdit([LONE], exposed(1))).toMatchObject({ written: 0, failed: [{ path: '/P/B.JPG.xmp', picture: LONE, reason: 'changed' }] })

		expect(saves).toHaveLength(2)
		expect(reported).toEqual([])
	})

	// spec: EDIT-001.14
	it('reports a failed request as unreachable', async () => {
		const { sidecars, saves } = sync({ answer: () => {
			throw new Error('offline')
		} })

		expect(await sidecars.writeEdit([LONE], exposed(1))).toMatchObject({ written: 0, failed: [{ path: '/P/B.JPG.xmp', picture: LONE, reason: 'unreachable' }] })
		expect(saves).toHaveLength(1)
	})

	// spec: EDIT-001.14
	it.each([
		['one honeycomb refuses', () => read(fixtureBytes('conflict.xmp')), 'conflict'],
		['one the server does not let it read', (): SidecarLookupAnswer => ({ result: 'locked' }), 'locked'],
	] as const)('reports %s with its reason and saves the pair\'s other sidecar', async (_name, first, reason) => {
		const { sidecars, saves } = sync({ lookup: (fileId) => (fileId === 11 ? first() : read(RATED)) })

		expect(await sidecars.writeEdit([PAIR], exposed(1))).toMatchObject({ written: 0, failed: [{ path: '/P/IMG_0001.NEF.xmp', picture: PAIR, reason }] })
		expect(saves.map((items) => items.map(idOf))).toEqual([[12]])
	})

	// spec: EDIT-001.14, XMP-001.32
	it('sends nothing when the written bytes do not read back, here for a character XML forbids', async () => {
		const { sidecars, saves } = sync()
		const failure = { path: '/P/B.JPG.xmp', picture: LONE, reason: 'selfCheck', tags: { added: ['An\u0001na'], removed: [] } }

		const [edit] = await Promise.all([sidecars.writeEdit([LONE], exposed(1)), sidecars.writeTags([LONE], failure.tags)])

		expect(edit).toMatchObject({ written: 0, failed: [failure] })
		expect(saves).toEqual([])
	})

	// spec: XMP-003.58
	it.each([
		['decision', (sidecars: ReturnType<typeof useSidecarSync>) => sidecars.write([LONE], () => ({ ...UNDECIDED, rating: 5 }), ['rating']), { fields: ['rating'] }],
		['tag change', (sidecars: ReturnType<typeof useSidecarSync>) => sidecars.writeTags([LONE], KIDS), { tags: KIDS }],
		['orientation', (sidecars: ReturnType<typeof useSidecarSync>) => sidecars.writeOrientation([LONE], () => 6), {}],
	])('still reports a failed %s written in the same pass, and not the picture whose edit alone failed', async (_name, other, kept) => {
		const { sidecars, reported } = sync({ answer: () => ({ result: 'locked' }) })
		const failure = { path: '/P/B.JPG.xmp', picture: LONE, reason: 'locked', ...kept }

		const [edit, alongside] = await Promise.all([sidecars.writeEdit([LONE, BARE], exposed(1)), other(sidecars)])

		expect(edit.failed).toEqual([failure, { path: '/P/C.JPG.xmp', picture: BARE, reason: 'locked' }])
		expect(alongside.failed).toEqual([failure])
		expect(reported).toEqual([[failure]])
	})
})

describe('useSidecarSync: readEdit', () => {
	it('reads the edit it just wrote without another lookup', async () => {
		const { sidecars, lookups } = sync()
		await sidecars.writeEdit([PAIR], exposed(1.5))

		const answer = await sidecars.readEdit(PAIR, SIZE, { kind: 'rendered' }, 1)

		expect('read' in answer && answer.read.settings.values.exposure).toBe(1.5)
		expect(lookups).toEqual([[11, 12]])
	})
})
