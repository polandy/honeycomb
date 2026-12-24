// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A second EXIF reader, written apart from src/logic/edit/exif-tiff.ts so an error in one does not hide in the other.

/** A field as text or numbers; a rational is its numerator and denominator. */
export type ExifValue = string | readonly number[]

/** The fields of one directory by tag, in file order. */
export type Directory = ReadonlyMap<number, ExifValue>

/** What a TIFF structure holds. */
export interface TiffReading {
	readonly byteOrder: string
	readonly main: Directory
	readonly exif: Directory | null
	readonly gps: Directory | null
	/** The offset of a second main directory, 0 for none; it would hold a thumbnail. */
	readonly next: number
}

/** A JPEG as its segments up to the scan. */
export interface JpegReading {
	readonly segments: readonly { readonly marker: number, readonly payload: Uint8Array }[]
	/** The scan's header, its data and the end of the picture. */
	readonly picture: Uint8Array
}

const EXIF_IDENTIFIER = 'Exif\0\0'

/** The bytes as one character each, to search for a text or a byte run. */
export function characters(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
}

/** The segments of a JPEG; fails on a byte that belongs to none. */
export function readJpeg(bytes: Uint8Array): JpegReading {
	const buffer = Buffer.from(bytes)
	if (buffer.readUInt16BE(0) !== 0xFFD8) {
		throw new Error('no start of image')
	}
	const segments = []
	let at = 2
	while (buffer.readUInt16BE(at) !== 0xFFDA) {
		if (buffer.readUInt8(at) !== 0xFF) {
			throw new Error(`no marker at ${at}`)
		}
		const length = buffer.readUInt16BE(at + 2)
		segments.push({ marker: buffer.readUInt8(at + 1), payload: bytes.slice(at + 4, at + 2 + length) })
		at += 2 + length
	}
	return { segments, picture: bytes.slice(at) }
}

/** The TIFF structure of a JPEG's only EXIF block. */
export function readExifOf(jpeg: Uint8Array): TiffReading {
	const blocks = readJpeg(jpeg).segments.filter(({ marker, payload }) => marker === 0xE1 && characters(payload.slice(0, 6)) === EXIF_IDENTIFIER)
	if (blocks.length !== 1) {
		throw new Error(`${blocks.length} EXIF blocks`)
	}
	return readTiff(blocks[0]!.payload.slice(6))
}

/** Reads a TIFF structure strictly: tags ascend, and offsets outside the bytes throw. */
export function readTiff(bytes: Uint8Array): TiffReading {
	const buffer = Buffer.from(bytes)
	const byteOrder = buffer.toString('latin1', 0, 2)
	const little = byteOrder === 'II'
	const short = (at: number): number => little ? buffer.readUInt16LE(at) : buffer.readUInt16BE(at)
	const long = (at: number): number => little ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at)
	const signed = (at: number): number => little ? buffer.readInt32LE(at) : buffer.readInt32BE(at)
	const value = (at: number): ExifValue => {
		const type = short(at + 2)
		const count = long(at + 4)
		const list = (width: number, total: number, read: (at: number) => number): number[] => {
			const start = width * total > 4 ? long(at + 8) : at + 8
			return Array.from({ length: total }, (_, index) => read(start + index * width))
		}
		const byte = (position: number): number => buffer.readUInt8(position)
		switch (type) {
			case 1: return list(1, count, byte)
			case 2: return String.fromCharCode(...list(1, count, byte)).replace(/\0$/, '')
			case 3: return list(2, count, short)
			case 4: return list(4, count, long)
			case 5: return list(4, count * 2, long)
			case 7: return String.fromCharCode(...list(1, count, byte))
			case 10: return list(4, count * 2, signed)
			default: throw new Error(`type ${type}`)
		}
	}
	const directory = (at: number): { fields: Directory, next: number } => {
		const count = short(at)
		const entries = Array.from({ length: count }, (_, index) => at + 2 + index * 12)
		const tags = entries.map(short)
		if (tags.some((tag, index) => index > 0 && tag <= tags[index - 1]!)) {
			throw new Error('tags do not ascend')
		}
		return { fields: new Map(entries.map((entry) => [short(entry), value(entry)])), next: long(at + 2 + count * 12) }
	}
	const { fields, next } = directory(long(4))
	const child = (tag: number): Directory | null => {
		const pointer = fields.get(tag)
		return pointer === undefined ? null : directory(Number(pointer[0])).fields
	}
	return { byteOrder, main: fields, exif: child(0x8769), gps: child(0x8825), next }
}
