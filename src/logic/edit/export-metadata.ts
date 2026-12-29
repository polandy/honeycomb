// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { ExifBlock, ExifField, ExifFields, KeptTags } from './exif-tiff.ts'

import { isCr3, readCr3Exif } from './cr3-exif.ts'
import { ExportMetadataError, isTiff, longField, MALFORMED, readExif, shortField, TRUNCATED, writeExif } from './exif-tiff.ts'

export { ExportMetadataError } from './exif-tiff.ts'

/** What the copy's metadata states beside the capture data. */
interface MetadataOptions {
	readonly size: Size
	readonly removeLocation: boolean
}

/** A JPEG segment: its marker, where it starts and ends, and its content. */
interface Segment {
	readonly marker: number
	readonly start: number
	readonly end: number
	readonly payload: Uint8Array
}

/** The tags that name the date and the camera, the last to go when the block is too large. */
const DATE_AND_CAMERA = [
	0x010F, // Make
	0x0110, // Model
	0x0132, // DateTime
	0x9003, // DateTimeOriginal
	0x9004, // DateTimeDigitized
	0x9010, // OffsetTime
	0x9011, // OffsetTimeOriginal
	0x9012, // OffsetTimeDigitized
	0x9290, // SubSecTime
	0x9291, // SubSecTimeOriginal
	0x9292, // SubSecTimeDigitized
] as const

/** Every other tag the copy keeps from the main and the EXIF directory. */
const OTHER_CAPTURE_DATA = [
	0x013B, // Artist
	0x8298, // Copyright
	0x829A, // ExposureTime
	0x829D, // FNumber
	0x8822, // ExposureProgram
	0x8827, // ISO
	0x9204, // ExposureBiasValue
	0x9207, // MeteringMode
	0x9209, // Flash
	0x920A, // FocalLength
	0xA403, // WhiteBalance
	0xA405, // FocalLengthIn35mmFilm
	0xA433, // LensMake
	0xA434, // LensModel
] as const

/** GPSVersionID to GPSHPositioningError, the whole location directory of EXIF 2.32. */
const GPS_TAG_COUNT = 0x20

const LAST_TO_DROP: ReadonlySet<number> = new Set(DATE_AND_CAMERA)
const CAPTURE_TAGS: ReadonlySet<number> = new Set([...DATE_AND_CAMERA, ...OTHER_CAPTURE_DATA])
const KEPT: KeptTags = {
	main: CAPTURE_TAGS,
	exif: CAPTURE_TAGS,
	gps: new Set(Array.from({ length: GPS_TAG_COUNT }, (_, tag) => tag)),
}

const ORIENTATION = 0x0112
const EXIF_VERSION = 0x9000
const COLOUR_SPACE = 0xA001
const PIXEL_WIDTH = 0xA002
const PIXEL_HEIGHT = 0xA003
const UPRIGHT = 1
const SRGB = 1
/** EXIF 2.32 as the four characters the field holds, of type UNDEFINED. */
const EXIF_VERSION_FIELD: ExifField = { type: 7, value: Uint8Array.from([0x30, 0x32, 0x33, 0x32]) }

const MARKER_START = 0xFF
const START_OF_IMAGE = 0xD8
const END_OF_IMAGE = 0xD9
const START_OF_SCAN = 0xDA
const APP1 = 0xE1
/** A marker and the length behind it, which counts itself. */
const MARKER_SIZE = 2
const LENGTH_SIZE = 2
const MAX_SEGMENT_LENGTH = 0xFFFF

const EXIF_IDENTIFIER = ascii('Exif\0\0')
const RAF_SIGNATURE = ascii('FUJIFILMCCD-RAW')
/** Where a RAF's header names the start of its embedded JPEG. */
const RAF_JPEG_POINTER_AT = 84
const MAX_TIFF_LENGTH = MAX_SEGMENT_LENGTH - LENGTH_SIZE - EXIF_IDENTIFIER.length
/** No picture is shorter; every known signature fits. */
const MIN_ORIGINAL_LENGTH = 16

/** The encoded JPEG with the capture data of the original: a JPEG, a TIFF-based RAW, a RAF or a CR3. */
export function withMetadata(encoded: Uint8Array, original: Uint8Array, { size, removeLocation }: MetadataOptions): Uint8Array {
	const captured = captureData(original, removeLocation)
	const metadata = captured === null ? colourSpaceOnly() : fittingBlock(captured, size)
	const segments = segmentsOf(encoded)
	requireEnd(encoded, segments)
	const kept = segments.filter(({ marker }) => marker !== APP1 && marker !== START_OF_SCAN)
	return concat([
		Uint8Array.of(MARKER_START, START_OF_IMAGE),
		exifSegment(metadata),
		...kept.map(({ start, end }) => encoded.subarray(start, end)),
		encoded.subarray(segments.at(-1)!.start),
	])
}

/** The TIFF structure that holds the original's EXIF; null for one without, or of another format. */
function exifBlockOf(original: Uint8Array): Uint8Array | null {
	if (original.length < MIN_ORIGINAL_LENGTH) {
		throw new ExportMetadataError(TRUNCATED)
	}
	if (isTiff(original)) {
		return original
	}
	if (startsWith(original, RAF_SIGNATURE)) {
		return exifOfJpeg(segmentsOf(rafPicture(original)))
	}
	if (!isJpeg(original)) {
		return null
	}
	const segments = segmentsOf(original)
	requireEnd(original, segments)
	return exifOfJpeg(segments)
}

/** The JPEG embedded in a RAF. */
function rafPicture(raf: Uint8Array): Uint8Array {
	const view = new DataView(raf.buffer, raf.byteOffset, raf.byteLength)
	const start = raf.length < RAF_JPEG_POINTER_AT + 4 ? raf.length : view.getUint32(RAF_JPEG_POINTER_AT)
	if (start >= raf.length) {
		throw new ExportMetadataError(TRUNCATED)
	}
	return raf.subarray(start)
}

/** The content of a JPEG's first EXIF segment. */
function exifOfJpeg(segments: readonly Segment[]): Uint8Array | null {
	const segment = segments.find(({ marker, payload }) => marker === APP1 && startsWith(payload, EXIF_IDENTIFIER))
	return segment?.payload.subarray(EXIF_IDENTIFIER.length) ?? null
}

/** The fields the copy takes from the original; null for one that has none to give. */
function captureData(original: Uint8Array, removeLocation: boolean): ExifBlock | null {
	const block = isCr3(original) ? readCr3Exif(original, KEPT) : tiffData(original)
	return block === null || !removeLocation ? block : { ...block, gps: new Map() }
}

/** The kept fields of the original's EXIF block, if it has one. */
function tiffData(original: Uint8Array): ExifBlock | null {
	const tiff = exifBlockOf(original)
	return tiff === null ? null : readExif(tiff, KEPT)
}

/** The metadata of a copy whose original has none. */
function colourSpaceOnly(): Uint8Array {
	return writeExif({ littleEndian: false, main: new Map(), exif: new Map([[COLOUR_SPACE, shortField(SRGB, false)]]), gps: new Map() })
}

/** The block as bytes that fit a segment; the largest fields go first, the date and the camera last. */
function fittingBlock(captured: ExifBlock, size: Size): Uint8Array {
	const droppable = [captured.main, captured.exif, captured.gps]
		.flatMap((fields) => [...fields].map(([tag, field]) => ({ field, last: fields !== captured.gps && LAST_TO_DROP.has(tag) })))
		.sort((a, b) => Number(a.last) - Number(b.last) || b.field.value.length - a.field.value.length)
	const dropped = new Set<ExifField>()
	let bytes = writeExif(withCopyFacts(captured, size))
	for (const { field } of droppable) {
		if (bytes.length <= MAX_TIFF_LENGTH) {
			break
		}
		dropped.add(field)
		const without = (fields: ExifFields): ExifFields => new Map([...fields].filter(([, kept]) => !dropped.has(kept)))
		bytes = writeExif(withCopyFacts({ ...captured, main: without(captured.main), exif: without(captured.exif), gps: without(captured.gps) }, size))
	}
	return bytes
}

/** The block with what is true of the copy: its pixels are upright, sRGB and of this size. */
function withCopyFacts(block: ExifBlock, size: Size): ExifBlock {
	const { littleEndian, main, exif } = block
	return {
		...block,
		main: new Map([...main, [ORIENTATION, shortField(UPRIGHT, littleEndian)]]),
		exif: new Map([
			...exif,
			[EXIF_VERSION, EXIF_VERSION_FIELD],
			[COLOUR_SPACE, shortField(SRGB, littleEndian)],
			[PIXEL_WIDTH, longField(size.width, littleEndian)],
			[PIXEL_HEIGHT, longField(size.height, littleEndian)],
		]),
	}
}

/** The APP1 segment around a TIFF structure. */
function exifSegment(tiff: Uint8Array): Uint8Array {
	const head = new Uint8Array(MARKER_SIZE + LENGTH_SIZE)
	head.set([MARKER_START, APP1])
	new DataView(head.buffer).setUint16(MARKER_SIZE, LENGTH_SIZE + EXIF_IDENTIFIER.length + tiff.length)
	return concat([head, EXIF_IDENTIFIER, tiff])
}

/** The segments of a JPEG up to its first scan, which is the last one. */
function segmentsOf(jpeg: Uint8Array): readonly Segment[] {
	if (!isJpeg(jpeg)) {
		throw new ExportMetadataError(MALFORMED)
	}
	const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength)
	const segments: Segment[] = []
	let start = MARKER_SIZE
	while (segments.at(-1)?.marker !== START_OF_SCAN) {
		const segment = segmentAt(jpeg, view, start)
		segments.push(segment)
		start = segment.end
	}
	return segments
}

/** The segment at an offset; fill bytes may stand before its marker. */
function segmentAt(jpeg: Uint8Array, view: DataView, start: number): Segment {
	let at = start
	while (jpeg[at] === MARKER_START && jpeg[at + 1] === MARKER_START) {
		at += 1
	}
	const contentAt = at + MARKER_SIZE + LENGTH_SIZE
	if (contentAt > jpeg.length) {
		throw new ExportMetadataError(TRUNCATED)
	}
	const length = view.getUint16(at + MARKER_SIZE)
	if (jpeg[at] !== MARKER_START || length < LENGTH_SIZE) {
		throw new ExportMetadataError(MALFORMED)
	}
	const end = at + MARKER_SIZE + length
	if (end > jpeg.length) {
		throw new ExportMetadataError(TRUNCATED)
	}
	return { marker: view.getUint8(at + 1), start, end, payload: jpeg.subarray(contentAt, end) }
}

/** Fails for a JPEG whose picture has no end; other data may follow it. */
function requireEnd(jpeg: Uint8Array, segments: readonly Segment[]): void {
	const scan = segments.at(-1)!.end
	let at = jpeg.lastIndexOf(END_OF_IMAGE)
	while (at > scan && jpeg[at - 1] !== MARKER_START) {
		at = jpeg.lastIndexOf(END_OF_IMAGE, at - 1)
	}
	if (at <= scan) {
		throw new ExportMetadataError(TRUNCATED)
	}
}

/** Whether the bytes start like a JPEG. */
function isJpeg(bytes: Uint8Array): boolean {
	return bytes[0] === MARKER_START && bytes[1] === START_OF_IMAGE
}

/** Whether the bytes start with these. */
function startsWith(bytes: Uint8Array, start: Uint8Array): boolean {
	return start.every((byte, index) => bytes[index] === byte)
}

/** The bytes of an ASCII text. */
function ascii(text: string): Uint8Array {
	return new TextEncoder().encode(text)
}

/** Several byte runs as one. */
function concat(parts: readonly Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
	let at = 0
	for (const part of parts) {
		out.set(part, at)
		at += part.length
	}
	return out
}
