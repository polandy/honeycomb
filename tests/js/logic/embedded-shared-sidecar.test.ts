// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'
import type { EmbeddedXmpAnswer } from '../../../src/logic/embedded-xmp.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { SidecarEdit } from '../../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { embeddedXmpSource } from '../../../src/logic/embedded-xmp.ts'
import { planSaves } from '../../../src/logic/sidecar-sync.ts'
import { embeddedRow, pictureState, xmpCacheSources } from '../../../src/logic/xmp-cache.ts'
import { sidecarDecision } from '../../../src/logic/xmp/decision.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { listingEntry, picturesOf } from './listing-entries.ts'
import { CANONICAL_TIME, fixtureBytes, itemsOf, packetOf, seq } from './xmp/xmp-builders.ts'

const NEF = listingEntry(1, '/P/IMG_0001.NEF', { mime: 'image/x-nikon-nef' })
const JPG = listingEntry(2, '/P/IMG_0001.JPG')
const HEIC = listingEntry(4, '/P/IMG_0001.HEIC', { mime: 'image/heic' })
const SHARED = '/P/IMG_0001.xmp'
const WEDDING: SidecarEdit = { tags: { added: ['Events/Wedding'], removed: [] } }
const EMBEDDED: EmbeddedXmpAnswer = {
	result: 'read',
	bytes: serializeXmp(packetOf({ 'digiKam:TagsList': seq(['People/Anna']), 'xmp:Rating': '4', 'digiKam:ColorLabel': '4' }), CANONICAL_TIME),
}
const STATED: Decision = { ...UNDECIDED, rating: 4, colourLabel: 'green' }
const STATES_NOTHING: [string, EmbeddedXmpAnswer][] = [
	['has no XMP', { result: 'none' }],
	['has broken XMP', { result: 'read', bytes: fixtureBytes('refused/unclosed.xmp') }],
]
const UNREAD: [string, EmbeddedXmpAnswer | undefined][] = [
	['notPermitted', { result: 'notPermitted' }],
	['locked', { result: 'locked' }],
	['unreachable', undefined],
]

/** The picture of the first entry in a folder whose other picture has the shared sidecar `Z.xmp`. */
function inSharedFolder(...entries: ListingEntry[]) {
	const pictures = picturesOf([...entries, listingEntry(90, '/P/Z.JPG'), listingEntry(91, '/P/Z.xmp')])
	return pictures.find((picture) => [picture.raw, picture.rendered].includes(entries[0]!))!
}

/** What the edit writes while the JPEG answers `embedded`: each path with its decision and tags, and the reasons of the failed ones. */
function plan(picture: ReturnType<typeof inSharedFolder>, edit: SidecarEdit, embedded?: EmbeddedXmpAnswer) {
	const { saves, failed } = planSaves(picture, edit, new Map(), new Map(), CANONICAL_TIME, undefined, new Map(embedded === undefined ? [] : [[JPG.fileId, embedded]]))
	return {
		saves: saves.map(({ path, item }) => [path, sidecarDecision(readXmp(item.bytes), picture.raw !== null && picture.rendered !== null), itemsOf(readXmp(item.bytes), 'digiKam:TagsList')]),
		failed: failed.map(({ path, reason }) => [path, reason]),
	}
}

describe('embeddedXmpSource in a folder with shared sidecars', () => {
	// spec: XMP-003.52
	it('is the JPEG, alone or beside its RAW, until the shared sidecar exists', () => {
		const known = new Map([[SHARED, { members: [JPG.fileId], fileId: 22, saved: null }]])

		expect([inSharedFolder(JPG), inSharedFolder(NEF, JPG)].map((picture) => embeddedXmpSource(picture))).toEqual([JPG, JPG])
		expect(embeddedXmpSource(inSharedFolder(NEF, JPG, listingEntry(12, SHARED)))).toBeNull()
		expect(embeddedXmpSource(inSharedFolder(JPG), known)).toBeNull()
	})

	// spec: XMP-003.52
	it('is none for a RAW alone and a HEIC', () => {
		expect([inSharedFolder(NEF), inSharedFolder(HEIC)].map((picture) => embeddedXmpSource(picture))).toEqual([null, null])
	})

	// spec: XMP-003.52
	it('is what the picture shows before it has a sidecar', () => {
		const picture = inSharedFolder(NEF, JPG)

		const state = pictureState(picture, new Map([[JPG.fileId, embeddedRow(JPG, EMBEDDED)!]]))

		expect(xmpCacheSources([picture])).toEqual([{ kind: 'embedded', entry: JPG }])
		expect([state.decision, state.tags]).toEqual([STATED, ['People/Anna']])
	})
})

describe('planSaves of a new shared sidecar', () => {
	// spec: XMP-003.52
	it.each([
		['a JPEG alone', inSharedFolder(JPG)],
		['a pair', inSharedFolder(NEF, JPG)],
	])('starts it from the embedded XMP of %s', (_name, picture) => {
		expect(plan(picture, { decision: { rating: 2 } }, EMBEDDED)).toEqual({ saves: [[SHARED, { ...STATED, rating: 2 }, ['People/Anna']]], failed: [] })
		expect(plan(picture, WEDDING, EMBEDDED)).toEqual({ saves: [[SHARED, STATED, ['Events/Wedding', 'People/Anna']]], failed: [] })
	})

	// spec: XMP-003.52
	it.each([
		['shared', inSharedFolder(JPG)],
		['own', picturesOf([JPG])[0]!],
	])('creates no %s sidecar for a cleared flag, which would hide the embedded tags', (_name, picture) => {
		expect(plan(picture, { decision: { flag: 'unflagged' } }, EMBEDDED)).toEqual({ saves: [], failed: [] })
		expect(plan(picture, { decision: { keepRaw: false } }, EMBEDDED)).toEqual({ saves: [], failed: [] })
	})

	// spec: XMP-003.52
	it('creates it without tags when the last embedded tag goes', () => {
		const untag: SidecarEdit = { tags: { added: [], removed: ['People/Anna'] } }

		expect(plan(inSharedFolder(JPG), untag, EMBEDDED)).toEqual({ saves: [[SHARED, STATED, undefined]], failed: [] })
		expect(plan(inSharedFolder(JPG), untag, { result: 'none' })).toEqual({ saves: [], failed: [] })
	})

	// spec: XMP-003.52
	it.each(STATES_NOTHING)('starts it from nothing when the JPEG %s', (_name, answer) => {
		expect(plan(inSharedFolder(NEF, JPG), { decision: { rating: 2 } }, answer)).toEqual({ saves: [[SHARED, { ...UNDECIDED, rating: 2 }, undefined]], failed: [] })
	})

	// spec: XMP-003.52
	it.each(UNREAD)('creates none and reports %s when the JPEG cannot be read', (reason, answer) => {
		expect(plan(inSharedFolder(NEF, JPG), { decision: { rating: 2 } }, answer)).toEqual({ saves: [], failed: [[SHARED, reason]] })
	})
})
