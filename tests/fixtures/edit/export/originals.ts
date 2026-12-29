// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Originals and encoded pictures built in code; the names and the place are made up.

/** One EXIF field: its tag, its TIFF type and its values. */
export type Entry = readonly [tag: number, type: number, values: string | readonly number[]]

/** The directories of a TIFF structure; `thumbnail` becomes a second main directory. */
export interface TiffParts {
	readonly littleEndian: boolean
	readonly main?: readonly Entry[]
	readonly exif?: readonly Entry[]
	readonly gps?: readonly Entry[]
	readonly thumbnail?: Uint8Array
	/** The magic number after the byte order mark, 42 by default. */
	readonly magic?: number
}

const ASCII = 2
const SHORT = 3
const LONG = 4
const RATIONAL = 5
const UNDEFINED = 7
const SIGNED_RATIONAL = 10
const WIDTHS: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 7: 1, 9: 4, 10: 4 }

/** 0.5 degrees, written with denominators that appear nowhere else. */
export const COORDINATE = [0, 1, 30, 1, 0, 7919] as const

export const MAIN: readonly Entry[] = [
	[0x010E, ASCII, 'A description that is not kept'],
	[0x010F, ASCII, 'Example Cameras'],
	[0x0110, ASCII, 'Model One'],
	[0x0112, SHORT, [6]],
	[0x0131, ASCII, 'Editor 1.0'],
	[0x0132, ASCII, '2026:05:06 07:08:09'],
	[0x013B, ASCII, 'Test Author'],
	[0x4746, SHORT, [5]],
	[0x8298, ASCII, 'Test Licence'],
]

export const EXIF: readonly Entry[] = [
	[0x829A, RATIONAL, [1, 250]],
	[0x829D, RATIONAL, [28, 10]],
	[0x8822, SHORT, [3]],
	[0x8827, SHORT, [400]],
	[0x9003, ASCII, '2026:05:06 07:08:09'],
	[0x9004, ASCII, '2026:05:06 07:08:10'],
	[0x9010, ASCII, '+02:00'],
	[0x9011, ASCII, '+02:00'],
	[0x9012, ASCII, '+02:00'],
	[0x9204, SIGNED_RATIONAL, [-1, 3]],
	[0x9207, SHORT, [5]],
	[0x9209, SHORT, [16]],
	[0x920A, RATIONAL, [50, 1]],
	[0x927C, UNDEFINED, 'MAKER NOTE of the camera'],
	[0x9291, ASCII, '42'],
	[0xA001, SHORT, [2]],
	[0xA002, LONG, [6000]],
	[0xA003, LONG, [4000]],
	[0xA403, SHORT, [1]],
	[0xA405, SHORT, [75]],
	[0xA431, ASCII, 'SERIAL-0001'],
	[0xA433, ASCII, 'Example Lenses'],
	[0xA434, ASCII, 'Lens 50mm F1.8'],
]

export const GPS: readonly Entry[] = [
	[0x0000, 1, [2, 3, 0, 0]],
	[0x0001, ASCII, 'N'],
	[0x0002, RATIONAL, COORDINATE],
	[0x0003, ASCII, 'E'],
	[0x0004, RATIONAL, COORDINATE],
]

/** The bytes of an ASCII text, without an end. */
export function text(value: string): Uint8Array {
	return Uint8Array.from(value, (character) => character.charCodeAt(0))
}

/** Several byte runs as one. */
export function join(...parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
	return Uint8Array.from(parts.flatMap((part) => [...part]))
}

/** A number as bytes in the given order. */
export function bytesOf(value: number, width: number, littleEndian: boolean): number[] {
	const bytes = Array.from({ length: width }, (_, index) => Math.floor((value < 0 ? value + 2 ** 32 : value) / 256 ** index) % 256)
	return littleEndian ? bytes : bytes.reverse()
}

/** The value bytes and the count of a field; texts of type ASCII end in NUL. */
function encode(entry: Entry, littleEndian: boolean): { data: number[], count: number } {
	const [, type, values] = entry
	if (typeof values === 'string') {
		const data = [...text(values), ...(type === ASCII ? [0] : [])]
		return { data, count: data.length }
	}
	const data = values.flatMap((value) => bytesOf(value, WIDTHS[type]!, littleEndian))
	return { data, count: type === RATIONAL || type === SIGNED_RATIONAL ? values.length / 2 : values.length }
}

/** A directory at an offset, its values right behind it, and where the next one is. */
function directory(entries: readonly Entry[], at: number, next: number, littleEndian: boolean): Uint8Array {
	const table: number[] = [...bytesOf(entries.length, 2, littleEndian)]
	const heap: number[] = []
	const heapAt = at + 2 + entries.length * 12 + 4
	for (const entry of entries) {
		const { data, count } = encode(entry, littleEndian)
		table.push(...bytesOf(entry[0], 2, littleEndian), ...bytesOf(entry[1], 2, littleEndian), ...bytesOf(count, 4, littleEndian))
		if (data.length <= 4) {
			table.push(...data, ...Array.from({ length: 4 - data.length }, () => 0))
		} else {
			table.push(...bytesOf(heapAt + heap.length, 4, littleEndian))
			heap.push(...data)
		}
	}
	return Uint8Array.from([...table, ...bytesOf(next, 4, littleEndian), ...heap])
}

/** A TIFF structure: the header, the sub-directories, and the main directory at the end, as some cameras write it. */
export function buildTiff({ littleEndian, main = [], exif = [], gps = [], thumbnail, magic = 42 }: TiffParts): Uint8Array {
	const exifAt = 8
	const exifBytes = directory(exif, exifAt, 0, littleEndian)
	const gpsAt = exifAt + exifBytes.length
	const gpsBytes = directory(gps, gpsAt, 0, littleEndian)
	const thumbnailAt = gpsAt + gpsBytes.length
	const picture = thumbnail ?? new Uint8Array()
	const secondAt = thumbnailAt + picture.length
	const second = thumbnail === undefined ? new Uint8Array() : directory([[0x0201, LONG, [thumbnailAt]], [0x0202, LONG, [picture.length]]], secondAt, 0, littleEndian)
	const mainAt = secondAt + second.length
	const pointers: Entry[] = [
		...(exif.length > 0 ? [[0x8769, LONG, [exifAt]] as const] : []),
		...(gps.length > 0 ? [[0x8825, LONG, [gpsAt]] as const] : []),
	]
	const mainBytes = directory([...main, ...pointers], mainAt, second.length > 0 ? secondAt : 0, littleEndian)
	const mark = text(littleEndian ? 'II' : 'MM')
	return join(mark, bytesOf(magic, 2, littleEndian), bytesOf(mainAt, 4, littleEndian), exifBytes, gpsBytes, picture, second, mainBytes)
}

/** A JPEG segment with its length. */
export function segment(marker: number, payload: Uint8Array): Uint8Array {
	return join([0xFF, marker], bytesOf(payload.length + 2, 2, false), payload)
}

/** A black greyscale JPEG a decoder opens, with extra segments before its tables. */
export function buildJpeg(width: number, height: number, extra: readonly Uint8Array[] = []): Uint8Array {
	const blocks = Math.ceil(width / 8) * Math.ceil(height / 8)
	const scan = Array.from({ length: Math.ceil(blocks / 4) }, (_, index) => {
		const used = Math.min(4, blocks - index * 4) * 2
		return 0xFF >> used
	})
	const frame = [8, ...bytesOf(height, 2, false), ...bytesOf(width, 2, false), 1, 1, 0x11, 0]
	const oneCode = [1, ...Array.from({ length: 15 }, () => 0), 0]
	return join(
		[0xFF, 0xD8],
		...extra,
		segment(0xDB, Uint8Array.from([0, ...Array.from({ length: 64 }, () => 1)])),
		segment(0xC0, Uint8Array.from(frame)),
		segment(0xC4, Uint8Array.from([0x00, ...oneCode])),
		segment(0xC4, Uint8Array.from([0x10, ...oneCode])),
		segment(0xDA, Uint8Array.from([1, 1, 0, 0, 63, 0])),
		scan,
		[0xFF, 0xD9],
	)
}

/** The JFIF segment a browser's encoder writes. */
export const JFIF = segment(0xE0, join(text('JFIF\0'), [1, 1, 0, 0, 1, 0, 1, 0, 0]))

/** An APP1 segment that holds a TIFF structure. */
export function exifSegment(tiff: Uint8Array): Uint8Array {
	return segment(0xE1, join(text('Exif\0\0'), tiff))
}

/** An APP1 segment with an edit, a rating and a pick label. */
export function xmpSegment(): Uint8Array {
	const packet = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
		+ '<rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"'
		+ ' xmlns:digiKam="http://www.digikam.org/ns/1.0/" crs:Exposure2012="+1.00" xmp:Rating="5" digiKam:PickLabel="3"/></rdf:RDF></x:xmpmeta>'
	return segment(0xE1, text(`http://ns.adobe.com/xap/1.0/\0${packet}`))
}

/** The TIFF structure of a photo with everything a camera writes. */
export function fullTiff(littleEndian: boolean, magic = 42): Uint8Array {
	return buildTiff({ littleEndian, main: MAIN, exif: EXIF, gps: GPS, thumbnail: buildJpeg(16, 8), magic })
}

/** A camera's JPEG with everything it writes. */
export function fullJpeg(littleEndian: boolean): Uint8Array {
	return buildJpeg(32, 16, [exifSegment(fullTiff(littleEndian)), xmpSegment()])
}

/** A RAF: its header names where the embedded JPEG starts. */
export function buildRaf(jpeg: Uint8Array, at = 160): Uint8Array {
	const header = new Uint8Array(160)
	header.set(text('FUJIFILMCCD-RAW 0201FF000000Example'))
	header.set(bytesOf(at, 4, false), 84)
	header.set(bytesOf(jpeg.length, 4, false), 88)
	return join(header, jpeg, text('sensor data'))
}

/** An ISO base media box. */
export function box(type: string, ...content: readonly (Uint8Array | readonly number[])[]): Uint8Array {
	const body = join(...content)
	return join(bytesOf(body.length + 8, 4, false), text(type), body)
}

/** The `uuid` under which Canon keeps its metadata boxes. */
export const CANON_UUID = [0x85, 0xC0, 0xB6, 0x87, 0x82, 0x0F, 0x11, 0xE0, 0x81, 0x11, 0xF4, 0xCE, 0x46, 0x2B, 0x6A, 0x48] as const

/** The metadata boxes of a full photo: the main, the EXIF and the location directory, each a TIFF of its own. */
export function cmtBoxes(littleEndian: boolean): { cmt1: Uint8Array, cmt2: Uint8Array, cmt4: Uint8Array } {
	return {
		cmt1: box('CMT1', buildTiff({ littleEndian, main: MAIN })),
		cmt2: box('CMT2', buildTiff({ littleEndian, main: EXIF })),
		cmt4: box('CMT4', buildTiff({ littleEndian, main: GPS })),
	}
}

/** A CR3 of boxes only: these in Canon's box of `moov`, and the sensor data behind it. */
export function buildCr3(...boxes: readonly Uint8Array[]): Uint8Array {
	return join(
		box('ftyp', text('crx '), [0, 0, 0, 1], text('crx isom')),
		box('moov', box('uuid', new Uint8Array(16)), box('uuid', CANON_UUID, box('CNCV', text('CanonCR3_001')), ...boxes), box('mvhd', new Uint8Array(8))),
		box('mdat', text('sensor data')),
	)
}

/** A CR3 with everything a camera writes. */
export function fullCr3(littleEndian: boolean): Uint8Array {
	const { cmt1, cmt2, cmt4 } = cmtBoxes(littleEndian)
	return buildCr3(cmt1, cmt2, cmt4)
}
