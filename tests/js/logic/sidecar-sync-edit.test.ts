// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { KnownSidecar, PlannedSave, SidecarEdit, SidecarLookupAnswer } from '../../../src/logic/sidecar-sync.ts'
import type { XmpCacheRow } from '../../../src/logic/xmp-cache.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { describe, expect, it } from 'vitest'
import { neutral } from '../../../src/logic/edit/schema.ts'
import { planSaves } from '../../../src/logic/sidecar-sync.ts'
import { embeddedRow, pictureState, sidecarRow } from '../../../src/logic/xmp-cache.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'
import { read, xmp } from './sidecar-answers.ts'
import { CANONICAL_TIME, fixtureBytes, packetOf, seq, textOf } from './xmp/xmp-builders.ts'

const NEF = listingEntry(1, '/P/IMG_0001.NEF', { mime: 'image/x-nikon-nef' })
const JPG = listingEntry(2, '/P/IMG_0001.JPG', { mtime: 50 })
const NEF_XMP = listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 100 })
const JPG_XMP = listingEntry(12, '/P/IMG_0001.JPG.xmp', { mtime: 100 })
const NO_EMBEDDED = new Map([[JPG.fileId, { result: 'none' as const }]])
const EXPOSED: EditSettings = { values: { exposure: 0.65 }, grayscale: false, crop: null }
const STATED = serializeXmp(packetOf({ 'xmp:Rating': '4', 'xmp:Label': 'Red', 'digiKam:PickLabel': '3', 'digiKam:TagsList': seq(['Places/Lisbon']), 'tiff:Orientation': '6' }), CANONICAL_TIME)

const editWrite = (settings: EditSettings | null): EditWrite => ({ settings, size: { width: 6000, height: 4000 }, source: { kind: 'rendered' }, orientation: 1 })
const answersOf = (...answers: [number, SidecarLookupAnswer][]) => new Map(answers)
const pathOf = ({ path }: PlannedSave) => path
const exposureOf = ({ item }: PlannedSave) => textOf(readXmp(item.bytes), 'crs:Exposure2012')

/** What the picture reads as once the saves landed, a created sidecar a moment after an existing one. */
function stateAfter(picture: Picture<ListingEntry>, saves: readonly PlannedSave[]) {
	const rows = new Map<number, XmpCacheRow>()
	const entries = saves.map(({ path, item }, index) => {
		const fileId = 'fileId' in item ? item.fileId : 40 + index
		rows.set(fileId, sidecarRow(fileId, 'new', item.bytes))
		return listingEntry(fileId, path, { mtime: 'fileId' in item ? 200 : 201 })
	})
	const members = [picture.raw, picture.rendered].filter((member) => member !== null)
	return pictureState(pictureOf(...members, ...entries), rows)
}

const JOINED: readonly (readonly [string, Omit<SidecarEdit, 'edit'>, Record<string, string>])[] = [
	['a decision', { decision: { rating: 2 } }, { 'xmp:Rating': '2', 'tiff:Orientation': '6' }],
	['an orientation', { orientation: 8 }, { 'xmp:Rating': '4', 'tiff:Orientation': '8' }],
]

describe('planSaves with an edit', () => {
	// spec: EDIT-001.6
	it('plans the same edit for both sidecars of a pair and never an original', () => {
		const { saves, failed } = planSaves(pictureOf(NEF, JPG, NEF_XMP, JPG_XMP), { edit: editWrite(EXPOSED) }, new Map(), answersOf([11, read(STATED)], [12, read(xmp({ 'xmp:Rating': '1' }))]), CANONICAL_TIME)

		expect(failed).toEqual([])
		expect(saves.map(({ item }) => ('fileId' in item ? item.fileId : item.path))).toEqual([11, 12])
		expect(saves.map(exposureOf)).toEqual(['+0.65', '+0.65'])
		expect(saves.map(({ item }) => textOf(readXmp(item.bytes), 'xmp:Rating'))).toEqual(['4', '1'])
	})

	// spec: EDIT-001.7, EDIT-001.15
	it('creates the missing sidecar beside an existing one with the decision, tags and orientation the picture states', () => {
		const picture = pictureOf(NEF, JPG, NEF_XMP)
		const before = pictureState(picture, new Map([[11, sidecarRow(11, 'e', STATED)], [2, embeddedRow(JPG, { result: 'none' })!]]))

		const { saves } = planSaves(picture, { edit: editWrite(EXPOSED) }, new Map(), answersOf([11, read(STATED)]), CANONICAL_TIME, undefined, NO_EMBEDDED)
		const after = stateAfter(picture, saves)

		expect(saves.map(pathOf)).toEqual(['/P/IMG_0001.NEF.xmp', '/P/IMG_0001.JPG.xmp'])
		expect(saves.map(exposureOf)).toEqual(['+0.65', '+0.65'])
		expect(before).toMatchObject({ decision: { rating: 4, flag: 'picked', colourLabel: 'red' }, tags: ['Places/Lisbon'], orientation: 6 })
		expect([after.decision, after.tags, after.orientation]).toEqual([before.decision, before.tags, before.orientation])
	})

	// spec: EDIT-001.7
	it.each([
		['older than the RAW\'s sidecar', 50],
		['newer than the RAW\'s sidecar', 150],
	])('keeps what a pair reads as when its new sidecar replaces an embedded XMP %s', (_name, mtime) => {
		const picture = pictureOf(NEF, { ...JPG, mtime }, NEF_XMP)
		const embedded = { result: 'read' as const, bytes: serializeXmp(packetOf({ 'xmp:Rating': '1', 'tiff:Orientation': '3', 'digiKam:TagsList': seq(['Kids']) }), CANONICAL_TIME) }
		const before = pictureState(picture, new Map([[11, sidecarRow(11, 'e', STATED)], [2, embeddedRow(picture.rendered!, embedded)!]]))

		const { saves } = planSaves(picture, { edit: editWrite(EXPOSED) }, new Map(), answersOf([11, read(STATED)]), CANONICAL_TIME, undefined, new Map([[2, embedded]]))
		const after = stateAfter(picture, saves)

		expect(before.decision.rating).toBe(mtime === 50 ? 4 : 1)
		expect(before.tags).toEqual(['Kids', 'Places/Lisbon'])
		expect([after.decision, after.tags, after.orientation]).toEqual([before.decision, before.tags, before.orientation])
	})

	it('creates a sidecar without an orientation where the picture states none', () => {
		const { saves } = planSaves(pictureOf(JPG), { edit: editWrite(EXPOSED) }, new Map(), new Map(), CANONICAL_TIME, undefined, NO_EMBEDDED)

		expect(saves.map((save) => [save.path, exposureOf(save), textOf(readXmp(save.item.bytes), 'tiff:Orientation')])).toEqual([['/P/IMG_0001.JPG.xmp', '+0.65', undefined]])
	})

	// spec: EDIT-001.7, EDIT-001.14
	it.each([
		['locked', { result: 'locked' }],
		['notPermitted', { result: 'notPermitted' }],
		['tooLarge', { result: 'tooLarge' }],
		['failed', { result: 'failed' }],
		['notFound', { result: 'notFound' }],
		['unreachable', undefined],
	] as const)('creates no sidecar beside an existing one that answers %s, and reports that one', (reason, answer) => {
		const picture = pictureOf(NEF, JPG, NEF_XMP)
		const answers = new Map(answer === undefined ? [] : [[11, answer] as const])
		const plan = (edit: SidecarEdit) => planSaves(picture, edit, new Map(), answers, CANONICAL_TIME, undefined, NO_EMBEDDED)
		const unread = { saves: [], failed: [{ path: '/P/IMG_0001.NEF.xmp', picture, reason }] }

		expect(plan({ edit: editWrite(EXPOSED) })).toEqual(unread)
		expect(plan({ edit: editWrite(EXPOSED), decision: { rating: 2 }, orientation: 8 })).toEqual(unread)
	})

	it('still creates a sidecar for a decision without an edit beside an unread one', () => {
		const { saves } = planSaves(pictureOf(NEF, JPG, NEF_XMP), { decision: { rating: 2 } }, new Map(), answersOf([11, { result: 'locked' }]), CANONICAL_TIME, undefined, NO_EMBEDDED)

		expect(saves.map(pathOf)).toEqual(['/P/IMG_0001.JPG.xmp'])
	})

	// spec: EDIT-001.15
	it.each([
		['one sidecar per member', pictureOf(NEF, JPG), ['/P/IMG_0001.NEF.xmp', '/P/IMG_0001.JPG.xmp']],
		['one shared sidecar', { ...pictureOf(NEF, JPG), sharedSidecars: true }, ['/P/IMG_0001.xmp']],
	])('creates only what the naming convention writes: %s', (_name, picture, paths) => {
		expect(planSaves(picture, { edit: editWrite(EXPOSED) }, new Map(), new Map(), CANONICAL_TIME, undefined, NO_EMBEDDED).saves.map(pathOf)).toEqual(paths)
	})

	// spec: EDIT-001.15
	it.each([
		['a neutral edit', neutral({ kind: 'rendered' })],
		['a crop of the whole photo', { ...EXPOSED, values: {}, crop: { cx: 0, cy: 0, w: 6000, h: 4000, angle: 0 } }],
		['a reset', null],
	])('creates no sidecar for %s, also where the JPEG embeds tags', (_name, settings) => {
		const embedded = new Map([[2, { result: 'read' as const, bytes: STATED }]])

		expect(planSaves(pictureOf(NEF, JPG), { edit: editWrite(settings) }, new Map(), new Map(), CANONICAL_TIME, undefined, embedded)).toEqual({ saves: [], failed: [] })
	})

	it('saves nothing when the sidecar already holds the edit', () => {
		const known = new Map<string, KnownSidecar>()
		const picture = pictureOf(JPG, JPG_XMP)
		const [first] = planSaves(picture, { edit: editWrite(EXPOSED) }, known, answersOf([12, read(STATED)]), CANONICAL_TIME).saves

		expect(planSaves(picture, { edit: editWrite(EXPOSED) }, known, answersOf([12, read(first!.item.bytes)]), CANONICAL_TIME)).toEqual({ saves: [], failed: [] })
	})

	// spec: XMP-003.58
	it.each(JOINED)('writes the edit and %s into the existing and the new sidecar', (_name, other, expected) => {
		const { saves } = planSaves(pictureOf(NEF, JPG, NEF_XMP), { ...other, edit: editWrite(EXPOSED) }, new Map(), answersOf([11, read(STATED)]), CANONICAL_TIME, undefined, NO_EMBEDDED)

		expect(saves.map((save) => [exposureOf(save), ...Object.keys(expected).map((name) => textOf(readXmp(save.item.bytes), name))])).toEqual([['+0.65', ...Object.values(expected)], ['+0.65', ...Object.values(expected)]])
	})

	// spec: EDIT-001.14
	it('reports a refused sidecar with its reason and still writes the pair\'s other one', () => {
		const refused = fixtureBytes('conflict.xmp')

		const { saves, failed } = planSaves(pictureOf(NEF, JPG, NEF_XMP, JPG_XMP), { edit: editWrite(EXPOSED) }, new Map(), answersOf([11, read(refused)], [12, read(STATED)]), CANONICAL_TIME)

		expect(failed.map(({ path, reason }) => [path, reason])).toEqual([['/P/IMG_0001.NEF.xmp', 'conflict']])
		expect(saves.map(pathOf)).toEqual(['/P/IMG_0001.JPG.xmp'])
	})
})
