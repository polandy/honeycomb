// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EmbeddedXmpAnswer } from '../../../src/logic/embedded-xmp.ts'
import type { SidecarEdit, SidecarLookupAnswer } from '../../../src/logic/sidecar-sync.ts'
import type { XmpPacket } from '../../../src/logic/xmp/model.ts'

import { describe, expect, it } from 'vitest'
import { neutral } from '../../../src/logic/edit/schema.ts'
import { seededSidecar } from '../../../src/logic/jpeg-seed.ts'
import { planSaves } from '../../../src/logic/sidecar-sync.ts'
import { sidecarValues } from '../../../src/logic/xmp/decision.ts'
import { NAMESPACE } from '../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'
import { read, xmp } from './sidecar-answers.ts'
import { CANONICAL_TIME, fixtureBytes, itemsOf, key, textOf } from './xmp/xmp-builders.ts'

const NEF = listingEntry(1, '/P/A.NEF', { mime: 'image/x-nikon-nef' })
const JPG = listingEntry(2, '/P/A.JPG', { mtime: 50 })
const ALONE = pictureOf(JPG)
const SHARED = { ...ALONE, sharedSidecars: true }
const PAIR = pictureOf(NEF, JPG)
const EVERYTHING = fixtureBytes('../tag-writer/sidecars/embedded-everything.xmp')
const EMBEDDED: EmbeddedXmpAnswer = { result: 'read', bytes: EVERYTHING }
const TAGS = ['Places/Lisbon']
/** What digiKam and other programs read of the embedded XMP that honeycomb only passes on. */
const PASSED_ON = ['dc:title', 'dc:description', 'xmpMM:DocumentID', 'photoshop:City'].map(key).concat([
	'http://ns.adobe.com/exif/1.0/ GPSLatitude',
	'http://www.metadataworkinggroup.com/schemas/regions/ Regions',
	'http://example.org/club/1.0/ Entry',
])
const VALUES = { rating: 4, flag: 'unflagged', colourLabel: 'green', keepRaw: null, orientation: 6 }
const SIZE = { width: 6000, height: 4000 }
const NEUTRAL = neutral({ kind: 'rendered' })
const EXPOSED: SidecarEdit = { edit: { settings: { ...NEUTRAL, values: { ...NEUTRAL.values, exposure: 0.65 } }, size: SIZE, source: { kind: 'rendered' }, orientation: 6 } }

/** The packets the edit writes, by path. */
function written(picture: typeof ALONE, edit: SidecarEdit, embedded: EmbeddedXmpAnswer = EMBEDDED, answers = new Map<number, SidecarLookupAnswer>()): Record<string, XmpPacket> {
	const { saves, failed } = planSaves(picture, edit, new Map(), answers, CANONICAL_TIME, undefined, new Map([[JPG.fileId, embedded]]))
	expect(failed).toEqual([])
	return Object.fromEntries(saves.map(({ path, item }) => [path, readXmp(item.bytes)]))
}

/** The properties of the packet honeycomb only passes on. */
const passedOn = ({ properties }: XmpPacket) => PASSED_ON.map((name) => properties.get(name))
const namespacesOf = ({ properties }: XmpPacket) => new Set([...properties.keys()].map((name) => name.slice(0, name.lastIndexOf(' '))))

describe('planSaves of a new sidecar over embedded XMP', () => {
	const writes: [string, SidecarEdit, object, string[]][] = [
		['a rating', { decision: { rating: 2 } }, { ...VALUES, rating: 2 }, TAGS],
		['a flag', { decision: { flag: 'picked' } }, { ...VALUES, flag: 'picked' }, TAGS],
		['a colour label', { decision: { colourLabel: 'red' } }, { ...VALUES, colourLabel: 'red' }, TAGS],
		['a removed colour label', { decision: { colourLabel: null } }, { ...VALUES, colourLabel: null }, TAGS],
		['a tag', { tags: { added: ['Trip'], removed: [] } }, VALUES, [...TAGS, 'Trip']],
		['a turn', { orientation: 3 }, { ...VALUES, orientation: 3 }, TAGS],
		['an edit', EXPOSED, VALUES, TAGS],
	]

	// spec: XMP-003.65
	it.each(writes)('keeps every other embedded value with %s, in both namings', (_name, edit, values, tags) => {
		const embedded = passedOn(readXmp(EVERYTHING))
		expect(embedded).not.toContain(undefined)

		for (const [picture, path] of [[ALONE, '/P/A.JPG.xmp'], [SHARED, '/P/A.xmp']] as const) {
			const saved = written(picture, edit)

			expect(Object.keys(saved)).toEqual([path])
			expect(sidecarValues(saved[path]!)).toEqual(values)
			expect(itemsOf(saved[path]!, 'digiKam:TagsList')).toEqual(tags)
			expect(itemsOf(saved[path]!, 'dc:subject')).toEqual(expect.arrayContaining(['Lisbon', 'yellow']))
			expect(passedOn(saved[path]!)).toEqual(embedded)
		}
	})

	// spec: XMP-003.65
	it('leaves out the develop settings already in the JPEG\'s pixels and the pointer to its extended XMP', () => {
		const saved = written(ALONE, { decision: { rating: 2 } })['/P/A.JPG.xmp']!

		expect([NAMESPACE.crs, NAMESPACE.darktable, NAMESPACE.honeycomb, 'http://ns.adobe.com/xmp/note/'].filter((name) => namespacesOf(saved).has(name))).toEqual([])
		expect(saved.wrapper?.xpacket ?? null).toBeNull()
	})

	// spec: XMP-003.65
	it('holds only the edit made in honeycomb, none the JPEG embeds', () => {
		const saved = written(ALONE, EXPOSED)['/P/A.JPG.xmp']!

		expect(textOf(saved, 'crs:Exposure2012')).toBe('+0.65')
		expect(saved.properties.has(key('honeycomb:Grain'))).toBe(false)
	})

	// spec: XMP-003.65
	it('keeps a label text honeycomb does not know until the colour label changes', () => {
		expect(textOf(written(ALONE, { decision: { rating: 2 } }, { result: 'read', bytes: xmp({ 'xmp:Label': 'To print' }) })['/P/A.JPG.xmp']!, 'xmp:Label')).toBe('To print')
	})

	// spec: XMP-003.65
	it('gives the RAW\'s new sidecar the decision and turn the JPEG embeds, as it wins a tie, and nothing else', () => {
		const turned = written(PAIR, { orientation: 3 })
		const rated = written(PAIR, { decision: { rating: 2 } })

		expect(sidecarValues(turned['/P/A.NEF.xmp']!)).toEqual({ ...VALUES, flag: null, orientation: 3 })
		expect(sidecarValues(rated['/P/A.NEF.xmp']!)).toEqual({ ...VALUES, flag: null, rating: 2 })
		expect(passedOn(rated['/P/A.NEF.xmp']!)).toEqual(PASSED_ON.map(() => undefined))
		expect(passedOn(rated['/P/A.JPG.xmp']!)).toEqual(passedOn(readXmp(EVERYTHING)))
	})

	// spec: XMP-003.65
	it('adds nothing of the embedded XMP to a sidecar that exists', () => {
		const picture = pictureOf(NEF, JPG, listingEntry(11, '/P/A.NEF.xmp'))
		const saved = written(picture, { decision: { rating: 2 } }, EMBEDDED, new Map([[11, read(xmp({ 'xmp:Rating': '1' }))]]))

		expect([...saved['/P/A.NEF.xmp']!.properties.keys()]).toEqual([key('xmp:MetadataDate'), key('xmp:Rating')])
		expect(passedOn(saved['/P/A.JPG.xmp']!)).toEqual(passedOn(readXmp(EVERYTHING)))
	})

	// spec: XMP-003.65
	it('keeps a label text honeycomb does not know beside a colour label another field states', () => {
		const packet = written(ALONE, { decision: { rating: 2 } })['/P/A.JPG.xmp']!

		expect([textOf(packet, 'xmp:Label'), textOf(packet, 'digiKam:ColorLabel')]).toEqual(['To print', '4'])
	})

	// spec: XMP-003.65
	it('takes the first of two values the JPEG embeds of one property', () => {
		const saved = written(ALONE, { tags: { added: ['Trip'], removed: [] } }, { result: 'read', bytes: fixtureBytes('conflict.xmp') })

		expect(sidecarValues(saved['/P/A.JPG.xmp']!).rating).toBe(sidecarValues(readXmp(fixtureBytes('conflict.xmp'))).rating)
		expect(itemsOf(saved['/P/A.JPG.xmp']!, 'digiKam:TagsList')).toContain('Trip')
	})

	// spec: XMP-003.65
	it('writes a turn alone, as before, for a JPEG without XMP', () => {
		expect([...written(ALONE, { orientation: 3 }, { result: 'none' })['/P/A.JPG.xmp']!.properties.keys()].sort()).toEqual([key('tiff:Orientation'), key('xmp:MetadataDate')].sort())
	})
})

describe('seededSidecar over embedded XMP', () => {
	/** The JPEG sidecar seeded from a RAW sidecar of the properties. */
	const seeded = (properties: Record<string, string>) => readXmp((seededSidecar(read(xmp(properties)), { packet: readXmp(EVERYTHING) }, CANONICAL_TIME) as { bytes: Uint8Array }).bytes)

	// spec: DELETE-003.19
	it('keeps what the RAW sidecar states and adds what only the JPEG embeds', () => {
		const packet = seeded({ 'xmp:Rating': '3', 'photoshop:City': 'Porto', 'digiKam:TagsList': 'Trip', 'dc:subject': 'Trip' })

		expect(sidecarValues(packet)).toEqual({ ...VALUES, rating: 3 })
		expect(textOf(packet, 'photoshop:City')).toBe('Porto')
		expect(itemsOf(packet, 'digiKam:TagsList')).toEqual(['Places/Lisbon', 'Trip'])
		expect(itemsOf(packet, 'dc:subject')).toEqual(['Lisbon', 'yellow', 'Trip'])
		expect(packet.properties.get(key('dc:title'))).toEqual(readXmp(EVERYTHING).properties.get(key('dc:title')))
	})

	// spec: DELETE-003.19
	it('keeps a label text of the RAW sidecar honeycomb does not know, beside the embedded colour label', () => {
		const embedded = { packet: readXmp(xmp({ 'xmp:Label': 'Red' })) }
		const answer = seededSidecar(read(xmp({ 'xmp:Rating': '3', 'xmp:Label': 'Second' })), embedded, CANONICAL_TIME) as { bytes: Uint8Array }

		expect([textOf(readXmp(answer.bytes), 'xmp:Label'), sidecarValues(readXmp(answer.bytes)).colourLabel]).toEqual(['Second', 'red'])
	})

	// spec: DELETE-003.19
	it('does not let a RAW sidecar that states none hide the embedded decision', () => {
		expect(sidecarValues(seeded({ 'xmp:Rating': '0', 'digiKam:ColorLabel': '0' }))).toEqual(VALUES)
	})

	// spec: DELETE-003.19
	it('keeps a reject the RAW sidecar states only by its rating, beside the embedded stars', () => {
		expect(sidecarValues(seeded({ 'xmp:Rating': '-1' }))).toEqual({ ...VALUES, flag: 'rejected' })
	})

	// spec: DELETE-003.19
	it('writes no label text beside the history of darktable, which would show it forever', () => {
		const packet = seeded({ 'darktable:xmp_version': '5', 'xmp:Rating': '1' })

		expect(textOf(packet, 'darktable:xmp_version')).toBe('5')
		expect([textOf(packet, 'digiKam:ColorLabel'), sidecarValues(packet).colourLabel]).toEqual(['4', 'green'])
		expect(textOf(packet, 'xmp:Label')).toBeUndefined()
	})

	// spec: DELETE-003.19
	it('gives no sidecar, and says why, while the JPEG cannot be read', () => {
		expect(seededSidecar(read(xmp({ 'xmp:Rating': '3' })), { failure: 'locked' }, CANONICAL_TIME)).toEqual({ reason: 'locked' })
	})
})
