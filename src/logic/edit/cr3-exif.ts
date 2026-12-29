// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExifBlock, ExifFields, KeptTags } from './exif-tiff.ts'

import { ExportMetadataError, readExif } from './exif-tiff.ts'

/** An ISO base media box. */
interface Box {
	readonly type: string
	readonly content: Uint8Array
}

/** The `ftyp` box with Canon's brand, behind the length at the start of a CR3. */
const CR3_BRAND = 'ftypcrx '
const TYPE_AT = 4
const TYPE_LENGTH = 4
/** The `uuid` under which Canon keeps its metadata boxes in `moov`. */
const CANON_UUID = [0x85, 0xC0, 0xB6, 0x87, 0x82, 0x0F, 0x11, 0xE0, 0x81, 0x11, 0xF4, 0xCE, 0x46, 0x2B, 0x6A, 0x48] as const
const BOX_HEADER = 8
const LARGE_BOX_HEADER = 16
/** The lengths that stand for "the length is 64-bit" and "to the end". */
const LARGE_SIZE = 1
const REST_SIZE = 0
const MOVIE_BOX = 'moov'
const UUID_BOX = 'uuid'
const NO_TAGS: ReadonlySet<number> = new Set()

/** Whether the bytes start like a Canon CR3. */
export function isCr3(bytes: Uint8Array): boolean {
	return textAt(bytes, TYPE_AT, CR3_BRAND.length) === CR3_BRAND
}

/** The kept fields of a CR3's metadata boxes, read as LISTING-004 does; null when none can be read. */
export function readCr3Exif(cr3: Uint8Array, kept: KeptTags): ExifBlock | null {
	const boxes = canonBoxes(cr3)
	// Each box is a TIFF structure whose first directory is the main, the EXIF or the location one.
	const main = firstDirectory(boxes, 'CMT1', kept.main)
	const exif = firstDirectory(boxes, 'CMT2', kept.exif)
	const gps = firstDirectory(boxes, 'CMT4', kept.gps)
	const first = main ?? exif ?? gps
	if (first === null) {
		return null
	}
	const { littleEndian } = first
	// The values keep their bytes, so a box of another order cannot join the block.
	const fields = (block: ExifBlock | null): ExifFields => block?.littleEndian === littleEndian ? block.main : new Map()
	return { littleEndian, main: fields(main), exif: fields(exif), gps: fields(gps) }
}

/** The boxes in Canon's `uuid` box of `moov`; none when the way there is missing or broken. */
function canonBoxes(cr3: Uint8Array): readonly Box[] {
	const moov = boxesOf(cr3).find(({ type }) => type === MOVIE_BOX)
	const canon = boxesOf(moov?.content ?? new Uint8Array())
		.find(({ type, content }) => type === UUID_BOX && CANON_UUID.every((byte, index) => content[index] === byte))
	return canon === undefined ? [] : boxesOf(canon.content.subarray(CANON_UUID.length))
}

/** The boxes up to the first one whose length does not fit. */
function boxesOf(bytes: Uint8Array): readonly Box[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	const boxes: Box[] = []
	let at = 0
	while (at + BOX_HEADER <= bytes.length) {
		let size = view.getUint32(at)
		let header = BOX_HEADER
		if (size === LARGE_SIZE && at + LARGE_BOX_HEADER <= bytes.length) {
			size = Number(view.getBigUint64(at + BOX_HEADER))
			header = LARGE_BOX_HEADER
		} else if (size === REST_SIZE) {
			size = bytes.length - at
		}
		if (size < header || at + size > bytes.length) {
			break
		}
		boxes.push({ type: textAt(bytes, at + TYPE_AT, TYPE_LENGTH), content: bytes.subarray(at + header, at + size) })
		at += size
	}
	return boxes
}

/** The kept fields of a box's first directory; null for a box that is missing or cannot be read. */
function firstDirectory(boxes: readonly Box[], name: string, tags: ReadonlySet<number>): ExifBlock | null {
	const box = boxes.find(({ type }) => type === name)
	if (box === undefined) {
		return null
	}
	try {
		return readExif(box.content, { main: tags, exif: NO_TAGS, gps: NO_TAGS })
	} catch (error) {
		if (error instanceof ExportMetadataError) {
			// A CR3 never fails the export for its metadata (EDIT-008.8).
			return null
		}
		throw error
	}
}

/** The bytes at a place as characters. */
function textAt(bytes: Uint8Array, at: number, length: number): string {
	return String.fromCharCode(...bytes.subarray(at, at + length))
}
