// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { withMetadata } from '../../../../src/logic/edit/export-metadata.ts'
import { box, buildCr3, buildJpeg, buildTiff, bytesOf, cmtBoxes, fullCr3, fullTiff, JFIF, join, MAIN, text } from '../../../fixtures/edit/export/originals.ts'
import { readExifOf } from './exif-reader.ts'

const ENCODED = buildJpeg(24, 16, [JFIF])
const OPTIONS = { size: { width: 24, height: 16 }, removeLocation: false }
const COLOUR_SPACE_ONLY = new Map([[0xA001, [1]]])
/** The EXIF fields that state facts of the copy itself. */
const COPY_FACTS = new Set([0x9000, 0xA001, 0xA002, 0xA003])
const { cmt1, cmt2, cmt4 } = cmtBoxes(true)
const FULL = fullCr3(true)

/** What the copy of an original states. */
function copyOf(original: Uint8Array, options = OPTIONS): ReturnType<typeof readExifOf> {
	return readExifOf(withMetadata(ENCODED, original, options))
}

const EXPECTED = copyOf(fullTiff(true))

/** A box whose header announces another length than it has. */
function lying(content: Uint8Array, length: number): Uint8Array {
	return join(bytesOf(length, 4, false), content.subarray(4))
}

describe('withMetadata of a CR3 original', () => {
	// spec: EDIT-008.8
	it.each([['little', true], ['big', false]] as const)('keeps what a TIFF of the same photo keeps, %s endian', (_order, littleEndian) => {
		expect(copyOf(fullCr3(littleEndian))).toEqual(copyOf(fullTiff(littleEndian)))
	})

	// spec: EDIT-008.8
	it('leaves the location out when it is removed', () => {
		const copy = copyOf(FULL, { ...OPTIONS, removeLocation: true })

		expect(copy.gps).toBeNull()
		expect(copy.exif).toEqual(EXPECTED.exif)
	})

	// spec: EDIT-008.8
	it('reads boxes with a 64-bit length and one that runs to the end', () => {
		const content = cmt1.subarray(8)
		const large = join(bytesOf(1, 4, false), text('CMT1'), bytesOf(0, 4, false), bytesOf(content.length + 16, 4, false), content)

		expect(copyOf(buildCr3(large, cmt2, cmt4))).toEqual(EXPECTED)
		const moov = FULL.subarray(box('ftyp', text('crx '), [0, 0, 0, 1], text('crx isom')).length, -box('mdat', text('sensor data')).length)
		expect(copyOf(join(box('ftyp', text('crx ')), lying(moov, 0)))).toEqual(EXPECTED)
	})

	// spec: EDIT-008.8
	it('keeps the rest when one metadata box is missing', () => {
		expect(copyOf(buildCr3(cmt2, cmt4)).main.has(0x0110)).toBe(false)
		expect(copyOf(buildCr3(cmt2, cmt4)).exif).toEqual(EXPECTED.exif)
		expect(copyOf(buildCr3(cmt1, cmt4)).exif).toEqual(new Map([...EXPECTED.exif!].filter(([tag]) => COPY_FACTS.has(tag))))
		expect(copyOf(buildCr3(cmt1, cmt2)).gps).toBeNull()
		expect(copyOf(buildCr3(cmt1, cmt2)).main).toEqual(new Map([...EXPECTED.main].filter(([tag]) => tag !== 0x8825)).set(0x8769, expect.anything()))
	})

	// spec: EDIT-008.8
	it.each([
		['no metadata box', buildCr3()],
		['no moov box', join(box('ftyp', text('crx ')), box('mdat', text('sensor data')))],
		['a moov box cut off', FULL.subarray(0, FULL.length - 100)],
		['a box cut inside its header', join(box('ftyp', text('crx ')), [0, 0, 1, 0, 0x6D])],
		['a 64-bit length cut off', join(box('ftyp', text('crx ')), bytesOf(1, 4, false), text('moov'), [0, 0])],
		['a moov length beyond the file', join(box('ftyp', text('crx ')), lying(box('moov'), 4096))],
		['a box length shorter than its header', buildCr3(lying(cmt1, 3), cmt2, cmt4)],
		['a box length beyond its parent', buildCr3(lying(cmt1, 100_000), cmt2, cmt4)],
	])('gives a copy without capture data for %s', (_case, original) => {
		const copy = copyOf(original)

		expect(copy.exif).toEqual(COLOUR_SPACE_ONLY)
		expect(copy.main.has(0x0110)).toBe(false)
		expect(copy.gps).toBeNull()
	})

	// spec: EDIT-008.8
	it.each([
		['is not a TIFF structure', box('CMT1', text('not a TIFF structure'))],
		['is empty', box('CMT1')],
		['is cut by a length too short', box('CMT1', buildTiff({ littleEndian: true, main: MAIN }).subarray(0, 40))],
	])('leaves out a metadata box that %s', (_case, broken) => {
		const copy = copyOf(buildCr3(cmt2, broken, cmt4))

		expect(copy.main.has(0x0110)).toBe(false)
		expect(copy.exif).toEqual(EXPECTED.exif)
		expect(copy.gps).toEqual(EXPECTED.gps)
	})

	// spec: EDIT-008.8
	it('leaves out a metadata box of another byte order than the first', () => {
		const copy = copyOf(buildCr3(cmt1, cmt2, cmtBoxes(false).cmt4))

		expect(copy.gps).toBeNull()
		expect(copy.exif).toEqual(EXPECTED.exif)
	})
})
