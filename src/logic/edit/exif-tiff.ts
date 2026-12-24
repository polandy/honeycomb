// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The bytes end before what they announce. */
export const TRUNCATED = 'truncated'
/** The bytes are not in the format they should be. */
export const MALFORMED = 'malformed'
const OFFSET_OUTSIDE = 'offset-outside'
const POINTER_LOOP = 'pointer-loop'

/** Why the metadata of a copy cannot be built. */
type ExportMetadataCode = typeof TRUNCATED | typeof MALFORMED | typeof OFFSET_OUTSIDE | typeof POINTER_LOOP

/** Thrown when an original or an encoded picture is broken; nothing is written then. */
export class ExportMetadataError extends Error {
	constructor(readonly code: ExportMetadataCode) {
		super(`The metadata of the copy cannot be built: ${code}`)
	}
}

/** One field: its TIFF type and its value's bytes, in the byte order of its block. */
export interface ExifField {
	readonly type: number
	readonly value: Uint8Array
}

/** The fields of one directory by tag. */
export type ExifFields = ReadonlyMap<number, ExifField>

/** The directories of a TIFF structure that hold capture data; an empty one is absent. */
export interface ExifBlock {
	readonly littleEndian: boolean
	readonly main: ExifFields
	readonly exif: ExifFields
	readonly gps: ExifFields
}

/** The tags to read from each directory. */
export type KeptTags = Readonly<Record<'main' | 'exif' | 'gps', ReadonlySet<number>>>

/** An entry of a directory, its value not read yet. */
interface Entry {
	readonly type: number
	readonly count: number
	/** Where the value, or the offset of a long one, stands. */
	readonly at: number
}

const LITTLE_ENDIAN_MARK = 0x4949
const BIG_ENDIAN_MARK = 0x4D4D
/** TIFF and its variants: ORF (`RO`, `RS`) and RW2 (`U`). */
const TIFF_MAGIC = 42
const MAGICS = new Set([TIFF_MAGIC, 0x4F52, 0x5352, 0x0055])
const HEADER_SIZE = 8
const MAGIC_AT = 2
const FIRST_DIRECTORY_AT = 4

const COUNT_SIZE = 2
const ENTRY_SIZE = 12
const ENTRY_COUNT_AT = 4
const ENTRY_VALUE_AT = 8
const NEXT_SIZE = 4
/** A value up to this size stands in its entry. */
const INLINE_SIZE = 4

/** The offset that stands for no directory. */
const NO_DIRECTORY = 0
const EXIF_POINTER = 0x8769
const GPS_POINTER = 0x8825

const SHORT = 3
const LONG = 4
/** The bytes of one value by its TIFF type, 1 to 12. */
const TYPE_SIZES: readonly number[] = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]

/** Whether the bytes start like a TIFF structure or a RAW file built as one. */
export function isTiff(bytes: Uint8Array): boolean {
	if (bytes.length < FIRST_DIRECTORY_AT) {
		return false
	}
	const view = viewOf(bytes)
	const mark = view.getUint16(0)
	return (mark === LITTLE_ENDIAN_MARK || mark === BIG_ENDIAN_MARK) && MAGICS.has(view.getUint16(MAGIC_AT, mark === LITTLE_ENDIAN_MARK))
}

/** Reads the kept fields; what is not kept may point anywhere. */
export function readExif(bytes: Uint8Array, kept: KeptTags): ExifBlock {
	if (bytes.length < HEADER_SIZE) {
		throw new ExportMetadataError(TRUNCATED)
	}
	if (!isTiff(bytes)) {
		throw new ExportMetadataError(MALFORMED)
	}
	const view = viewOf(bytes)
	const littleEndian = view.getUint16(0) === LITTLE_ENDIAN_MARK
	const visited = new Set<number>()
	const directoryAt = (offset: number): ReadonlyMap<number, Entry> => {
		if (visited.has(offset)) {
			throw new ExportMetadataError(POINTER_LOOP)
		}
		visited.add(offset)
		return readDirectory(view, offset, littleEndian)
	}
	const main = directoryAt(view.getUint32(FIRST_DIRECTORY_AT, littleEndian))
	const child = (tag: number): ReadonlyMap<number, Entry> => {
		const pointer = main.get(tag)
		const offset = pointer === undefined ? NO_DIRECTORY : view.getUint32(pointer.at, littleEndian)
		return offset === NO_DIRECTORY ? new Map() : directoryAt(offset)
	}
	const fields = (directory: ReadonlyMap<number, Entry>, tags: ReadonlySet<number>): ExifFields => new Map([...directory]
		.filter(([tag, { type, count }]) => tags.has(tag) && (TYPE_SIZES[type] ?? 0) * count > 0)
		.map(([tag, entry]) => [tag, { type: entry.type, value: readValue(bytes, view, entry, littleEndian) }]))
	return {
		littleEndian,
		main: fields(main, kept.main),
		exif: fields(child(EXIF_POINTER), kept.exif),
		gps: fields(child(GPS_POINTER), kept.gps),
	}
}

/** Writes a TIFF structure with the given fields and the pointers between its directories. */
export function writeExif({ littleEndian, main, exif, gps }: ExifBlock): Uint8Array {
	const pointers = gps.size > 0 ? 2 : 1
	const exifAt = HEADER_SIZE + sizeOf(main) + pointers * ENTRY_SIZE
	const gpsAt = exifAt + sizeOf(exif)
	const linked = new Map([...main, [EXIF_POINTER, longField(exifAt, littleEndian)]])
	if (gps.size > 0) {
		linked.set(GPS_POINTER, longField(gpsAt, littleEndian))
	}
	const out = new Uint8Array(gpsAt + (gps.size > 0 ? sizeOf(gps) : 0))
	const view = viewOf(out)
	view.setUint16(0, littleEndian ? LITTLE_ENDIAN_MARK : BIG_ENDIAN_MARK)
	view.setUint16(MAGIC_AT, TIFF_MAGIC, littleEndian)
	view.setUint32(FIRST_DIRECTORY_AT, HEADER_SIZE, littleEndian)
	writeDirectory(out, HEADER_SIZE, linked, littleEndian)
	writeDirectory(out, exifAt, exif, littleEndian)
	if (gps.size > 0) {
		writeDirectory(out, gpsAt, gps, littleEndian)
	}
	return out
}

/** A field with one 16-bit number. */
export function shortField(value: number, littleEndian: boolean): ExifField {
	const bytes = new Uint8Array(2)
	viewOf(bytes).setUint16(0, value, littleEndian)
	return { type: SHORT, value: bytes }
}

/** A field with one 32-bit number. */
export function longField(value: number, littleEndian: boolean): ExifField {
	const bytes = new Uint8Array(4)
	viewOf(bytes).setUint32(0, value, littleEndian)
	return { type: LONG, value: bytes }
}

/** The view of exactly these bytes. */
function viewOf(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/** The entries of the directory at an offset. */
function readDirectory(view: DataView, offset: number, littleEndian: boolean): ReadonlyMap<number, Entry> {
	requireInside(view, offset, COUNT_SIZE)
	const count = view.getUint16(offset, littleEndian)
	const first = offset + COUNT_SIZE
	requireInside(view, first, count * ENTRY_SIZE)
	return new Map(Array.from({ length: count }, (_, index) => {
		const at = first + index * ENTRY_SIZE
		const entry = { type: view.getUint16(at + 2, littleEndian), count: view.getUint32(at + ENTRY_COUNT_AT, littleEndian), at: at + ENTRY_VALUE_AT }
		return [view.getUint16(at, littleEndian), entry]
	}))
}

/** The bytes of an entry's value, as they stand in the block. */
function readValue(bytes: Uint8Array, view: DataView, { type, count, at }: Entry, littleEndian: boolean): Uint8Array {
	const size = TYPE_SIZES[type]! * count
	const start = size > INLINE_SIZE ? view.getUint32(at, littleEndian) : at
	requireInside(view, start, size)
	return bytes.slice(start, start + size)
}

/** Fails unless the block holds this range. */
function requireInside(view: DataView, start: number, size: number): void {
	if (start + size > view.byteLength) {
		throw new ExportMetadataError(OFFSET_OUTSIDE)
	}
}

/** The room a long value takes behind its directory; TIFF wants even offsets. */
function roomOf({ value }: ExifField): number {
	return value.length > INLINE_SIZE ? value.length + value.length % 2 : 0
}

/** The bytes of a directory with its long values. */
function sizeOf(fields: ExifFields): number {
	return [...fields.values()].reduce((sum, field) => sum + roomOf(field), COUNT_SIZE + fields.size * ENTRY_SIZE + NEXT_SIZE)
}

/** Writes a directory in tag order, its long values right behind it and no next directory. */
function writeDirectory(out: Uint8Array, offset: number, fields: ExifFields, littleEndian: boolean): void {
	const view = viewOf(out)
	view.setUint16(offset, fields.size, littleEndian)
	let at = offset + COUNT_SIZE
	let valueAt = at + fields.size * ENTRY_SIZE + NEXT_SIZE
	for (const [tag, field] of [...fields].sort(([a], [b]) => a - b)) {
		view.setUint16(at, tag, littleEndian)
		view.setUint16(at + 2, field.type, littleEndian)
		view.setUint32(at + ENTRY_COUNT_AT, field.value.length / TYPE_SIZES[field.type]!, littleEndian)
		if (roomOf(field) > 0) {
			view.setUint32(at + ENTRY_VALUE_AT, valueAt, littleEndian)
			out.set(field.value, valueAt)
			valueAt += roomOf(field)
		} else {
			out.set(field.value, at + ENTRY_VALUE_AT)
		}
		at += ENTRY_SIZE
	}
}
