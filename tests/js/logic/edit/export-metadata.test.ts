// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Entry } from '../../../fixtures/edit/export/originals.ts'

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ExportMetadataError, withMetadata } from '../../../../src/logic/edit/export-metadata.ts'
import { buildJpeg, buildRaf, buildTiff, bytesOf, COORDINATE, EXIF, exifSegment, fullJpeg, fullTiff, GPS, JFIF, join, MAIN, segment, text, xmpSegment } from '../../../fixtures/edit/export/originals.ts'
import { characters, readExifOf, readJpeg } from './exif-reader.ts'

const ENCODED = buildJpeg(24, 16, [JFIF])
const OPTIONS = { size: { width: 24, height: 16 }, removeLocation: false }
const WITHOUT_LOCATION = { ...OPTIONS, removeLocation: true }
const ORDERS = [['little', true], ['big', false]] as const
const DROPPED = new Set([0x010E, 0x0112, 0x0131, 0x4746, 0x927C, 0xA001, 0xA002, 0xA003, 0xA431])
const LOCATION_POINTER = 0x8825

/** The fields of the original the copy keeps, as the reader gives them. */
function kept(entries: readonly Entry[]): [number, Entry[2]][] {
	return entries.filter(([tag]) => !DROPPED.has(tag)).map(([tag, , value]) => [tag, value])
}

/** The fields without the pointers to other directories, whose offsets are the writer's own. */
function fieldsOf(directory: ReadonlyMap<number, unknown>): Map<number, unknown> {
	return new Map([...directory].filter(([tag]) => tag !== 0x8769 && tag !== LOCATION_POINTER))
}

const COPY_EXIF = [[0x9000, '0232'], [0xA001, [1]], [0xA002, [24]], [0xA003, [16]]] as const

/** A JPEG whose only fields are these. */
function jpegWith(main: readonly Entry[], exif: readonly Entry[] = []): Uint8Array {
	return buildJpeg(8, 8, [exifSegment(buildTiff({ littleEndian: true, main, exif }))])
}

/** The error an original gives, or the bytes it wrongly gave. */
function failure(original: Uint8Array, encoded = ENCODED): unknown {
	try {
		return withMetadata(encoded, original, OPTIONS)
	} catch (error) {
		return error
	}
}

describe.each(ORDERS)('withMetadata of a %s endian original', (_order, littleEndian) => {
	const copy = withMetadata(ENCODED, fullJpeg(littleEndian), OPTIONS)

	// spec: EDIT-008.8
	it('keeps the capture data and the location and states the copy\'s own facts', () => {
		const exif = readExifOf(copy)

		expect(fieldsOf(exif.main)).toEqual(new Map<number, unknown>([...kept(MAIN), [0x0112, [1]]]))
		expect(exif.exif).toEqual(new Map<number, unknown>([...kept(EXIF), ...COPY_EXIF]))
		expect(exif.gps).toEqual(new Map(kept(GPS)))
	})

	// spec: EDIT-008.8
	it('leaves the thumbnail, the maker note, the settings, the rating and the flag behind', () => {
		expect(readExifOf(copy).next).toBe(0)
		expect(characters(copy).split('\xFF\xD8')).toHaveLength(2)
		expect(characters(copy)).not.toMatch(/MAKER NOTE|xmpmeta|crs:|Rating|PickLabel/)
	})

	// spec: EDIT-008.8
	it('leaves no byte of the location when it is removed', () => {
		const bytes = characters(Uint8Array.from(COORDINATE.slice(4).flatMap((value) => bytesOf(value, 4, littleEndian))))
		const removed = withMetadata(ENCODED, fullJpeg(littleEndian), WITHOUT_LOCATION)

		expect(characters(copy)).toContain(bytes)
		expect(characters(removed)).not.toContain(bytes)
		expect(readExifOf(removed).main.has(LOCATION_POINTER)).toBe(false)
		expect(readExifOf(removed).exif).toEqual(readExifOf(copy).exif)
	})

	// spec: EDIT-008.8
	it('reads the same data from a RAW header and from the picture in a RAF', () => {
		const expected = readExifOf(copy)

		expect(readExifOf(withMetadata(ENCODED, fullTiff(littleEndian), OPTIONS))).toEqual(expected)
		expect(readExifOf(withMetadata(ENCODED, fullTiff(littleEndian, 0x4F52), OPTIONS))).toEqual(expected)
		expect(readExifOf(withMetadata(ENCODED, buildRaf(fullJpeg(littleEndian)), OPTIONS))).toEqual(expected)
	})
})

describe('withMetadata', () => {
	it('reads the header a real camera wrote', () => {
		const header = readFileSync('tests/fixtures/raw-headers/canon-eos-7d.cr2')
		const exif = readExifOf(withMetadata(ENCODED, header, OPTIONS))

		expect(exif.main.get(0x010F)).toBe('Canon')
		expect(exif.main.get(0x0110)).toBe('Canon EOS 7D')
	})

	it('puts one block right after the start and keeps the rest of the picture', () => {
		const { segments, picture } = readJpeg(withMetadata(ENCODED, fullJpeg(true), OPTIONS))
		const before = readJpeg(ENCODED)

		expect(segments[0]!.marker).toBe(0xE1)
		expect(segments.slice(1)).toEqual(before.segments)
		expect(picture).toEqual(before.picture)
	})

	it('replaces the EXIF and XMP an encoder wrote', () => {
		const encoded = buildJpeg(24, 16, [JFIF, exifSegment(buildTiff({ littleEndian: true, main: [[0x0131, 2, 'Encoder']] })), xmpSegment()])

		expect(withMetadata(encoded, fullJpeg(true), OPTIONS)).toEqual(withMetadata(ENCODED, fullJpeg(true), OPTIONS))
	})

	// spec: EDIT-008.8
	it.each([
		['a JPEG without EXIF', buildJpeg(8, 8, [JFIF, xmpSegment()])],
		['another picture format', join([0x89], text('PNG\r\n\x1A\n and its chunks'))],
	])('gives %s the colour space only', (_case, original) => {
		const copy = withMetadata(ENCODED, original, OPTIONS)
		const exif = readExifOf(copy)

		expect([...exif.main.keys()]).toEqual([0x8769])
		expect(exif.exif).toEqual(new Map([[0xA001, [1]]]))
		expect(readJpeg(copy).picture).toEqual(readJpeg(ENCODED).picture)
	})

	it('reads an original with fill bytes between its segments', () => {
		const original = buildJpeg(8, 8, [Uint8Array.of(0xFF, 0xFF), exifSegment(fullTiff(true))])

		expect(readExifOf(withMetadata(ENCODED, original, OPTIONS)).main.get(0x0110)).toBe('Model One')
	})
})

describe('withMetadata at the end of the picture', () => {
	it('accepts data behind the end, as phones write it', () => {
		const original = join(fullJpeg(true), text('trailer \xD9'))

		expect(readExifOf(withMetadata(ENCODED, original, OPTIONS)).main.get(0x0110)).toBe('Model One')
	})

	// spec: EDIT-008.9
	it('does not take a single byte of the picture data for the end', () => {
		expect(failure(join(fullJpeg(true).slice(0, -2), [0xD9, 0x12, 0xD9]))).toMatchObject({ code: 'truncated' })
	})
})

describe('withMetadata of an original with more than 64 KB', () => {
	const LARGE = 'x'.repeat(40000)

	it('drops the largest field first and keeps the others', () => {
		const original = buildTiff({ littleEndian: true, main: [...MAIN.filter(([tag]) => tag !== 0x013B && tag !== 0x8298), [0x013B, 2, `${LARGE}x`], [0x8298, 2, LARGE]], exif: EXIF })
		const exif = readExifOf(withMetadata(ENCODED, original, OPTIONS))

		expect(exif.main.has(0x013B)).toBe(false)
		expect(exif.main.get(0x8298)).toBe(LARGE)
		expect(exif.exif).toEqual(new Map<number, unknown>([...kept(EXIF), ...COPY_EXIF]))
	})

	it('drops the date and the camera last', () => {
		const original = buildTiff({ littleEndian: false, main: [[0x010F, 2, LARGE], [0x013B, 2, 'x'.repeat(30000)]], exif: [[0x9003, 2, '2026:05:06 07:08:09']] })
		const exif = readExifOf(withMetadata(ENCODED, original, OPTIONS))

		expect(exif.main.get(0x010F)).toBe(LARGE)
		expect(exif.main.has(0x013B)).toBe(false)
		expect(exif.exif!.get(0x9003)).toBe('2026:05:06 07:08:09')
	})

	it('still fits when the camera alone is too large', () => {
		const original = buildTiff({ littleEndian: true, main: [[0x010F, 2, 'x'.repeat(70000)], [0x0110, 2, 'Model One']], exif: [[0x829A, 5, [1, 250]]] })
		const exif = readExifOf(withMetadata(ENCODED, original, OPTIONS))

		expect(fieldsOf(exif.main)).toEqual(new Map<number, unknown>([[0x0110, 'Model One'], [0x0112, [1]]]))
	})

	it('fills a segment to its last byte and drops the field one byte later', () => {
		const room = (length: number): unknown => readExifOf(withMetadata(ENCODED, jpegless(length), OPTIONS)).main.get(0x013B)
		// 65,527 bytes of TIFF: the header, two directories of three and four fields, and the text with its end.
		const longest = 65526 - 8 - (2 + 3 * 12 + 4) - (2 + 4 * 12 + 4) - 1

		expect(room(longest)).toBe('x'.repeat(longest))
		expect(room(longest + 1)).toBeUndefined()
	})
})

/** A RAW header whose only field is an author of this length. */
function jpegless(length: number): Uint8Array {
	return buildTiff({ littleEndian: true, main: [[0x013B, 2, 'x'.repeat(length)]] })
}

describe('withMetadata of a broken original', () => {
	// spec: EDIT-008.9
	it('fails for a JPEG cut at any byte', () => {
		const original = fullJpeg(true)
		const failures = Array.from({ length: original.length }, (_, length) => failure(original.slice(0, length)))

		expect(failures.filter((error) => !(error instanceof ExportMetadataError && error.code === 'truncated'))).toEqual([])
	})

	// spec: EDIT-008.9
	it.each([
		['a RAW header cut in its directory', fullTiff(true).slice(0, -30), 'offset-outside'],
		['a RAF cut before its picture', buildRaf(fullJpeg(true)).slice(0, 120), 'truncated'],
		['a RAF cut in its header', buildRaf(fullJpeg(true)).slice(0, 86), 'truncated'],
		['a RAF cut in its picture', buildRaf(fullJpeg(true)).slice(0, 300), 'truncated'],
		['a RAF whose picture is none', buildRaf(text('no picture at all')), 'malformed'],
		['bytes between two segments', buildJpeg(8, 8, [text('stray bytes')]), 'malformed'],
		['a segment shorter than its length', buildJpeg(8, 8, [Uint8Array.of(0xFF, 0xE2, 0, 1)]), 'malformed'],
		['an EXIF block that is none', buildJpeg(8, 8, [segment(0xE1, text('Exif\0\0no TIFF here'))]), 'malformed'],
		['a pointer loop', buildJpeg(8, 8, [exifSegment(join(text('II'), [42, 0, 8, 0, 0, 0, 1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0]))]), 'pointer-loop'],
	])('fails for %s', (_case, original, code) => {
		const error = failure(original)

		expect(error).toBeInstanceOf(ExportMetadataError)
		expect(error).toMatchObject({ code })
	})

	it('fails for an encoded picture that is no JPEG', () => {
		expect(failure(jpegWith([]), text('not a picture, but long enough'))).toMatchObject({ code: 'malformed' })
	})

	it('fails for an encoded picture without its end', () => {
		expect(failure(jpegWith([]), ENCODED.slice(0, -1))).toMatchObject({ code: 'truncated' })
	})
})
