// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads and writes the one PNG format the references use: 8-bit RGB, not interlaced.
import { Buffer } from 'node:buffer'
import { crc32, deflateSync, inflateSync } from 'node:zlib'

/** A picture of 8-bit red, green and blue, row by row. */
export interface Rgb8 {
	readonly width: number
	readonly height: number
	readonly data: Uint8Array
}

/** Thrown for bytes that are not a readable PNG of this format; the caller names the file. */
export class PngError extends Error {}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
/** Bit depth 8, colour type RGB, and the only compression, filter and interlace methods used. */
const FORMAT = Buffer.from([8, 2, 0, 0, 0])
const SIZE_LENGTH = 8
const LENGTH_SIZE = 4
const TYPE_SIZE = 4
const CHECKSUM_SIZE = 4
/** The values of one pixel: red, green, blue. */
export const CHANNELS = 3
const BEST_COMPRESSION = 9

/** The filter types: none, left, up, average and Paeth. */
export const PNG_FILTERS = [0, 1, 2, 3, 4] as const

/** How a row is stored: as the difference to a prediction. */
export type PngFilter = typeof PNG_FILTERS[number]

/** The neighbour nearest to left + up − corner, as the PNG standard breaks its ties. */
function paeth(left: number, up: number, corner: number): number {
	const estimate = left + up - corner
	const [toLeft, toUp, toCorner] = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - corner)]
	if (toLeft <= toUp && toLeft <= toCorner) {
		return left
	}
	return toUp <= toCorner ? up : corner
}

const PREDICT: Readonly<Record<PngFilter, (left: number, up: number, corner: number) => number>> = {
	0: () => 0,
	1: (left) => left,
	2: (_left, up) => up,
	3: (left, up) => Math.floor((left + up) / 2),
	4: paeth,
}

/** Whether a filter byte is one of the standard's. */
function isFilter(value: number | undefined): value is PngFilter {
	return PNG_FILTERS.some((filter) => filter === value)
}

/** The prediction of the value at an index of a row from the unfiltered values around it. */
function predicted(filter: PngFilter, row: Uint8Array, above: Uint8Array, index: number): number {
	return PREDICT[filter](row[index - CHANNELS] ?? 0, above[index] ?? 0, above[index - CHANNELS] ?? 0)
}

/** One chunk: length, type, content and checksum. */
function chunk(type: string, content: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(type, 'latin1'), content])
	const [length, checksum] = [Buffer.alloc(LENGTH_SIZE), Buffer.alloc(CHECKSUM_SIZE)]
	length.writeUInt32BE(content.length)
	checksum.writeUInt32BE(crc32(body))
	return Buffer.concat([length, body, checksum])
}

/** The picture as a PNG file with one filter for every row; Paeth packs a photo best. */
export function writePng({ width, height, data }: Rgb8, filter: PngFilter = 4): Uint8Array {
	const stride = width * CHANNELS
	const rows = Array.from({ length: height }, (_, y) => {
		const row = data.subarray(y * stride, (y + 1) * stride)
		const above = data.subarray(Math.max(0, y - 1) * stride, y * stride)
		return Buffer.concat([Buffer.of(filter), row.map((value, index) => value - predicted(filter, row, above, index))])
	})
	const size = Buffer.alloc(SIZE_LENGTH)
	size.writeUInt32BE(width)
	size.writeUInt32BE(height, LENGTH_SIZE)
	return new Uint8Array(Buffer.concat([
		SIGNATURE,
		chunk('IHDR', Buffer.concat([size, FORMAT])),
		chunk('IDAT', deflateSync(Buffer.concat(rows), { level: BEST_COMPRESSION })),
		chunk('IEND', Buffer.alloc(0)),
	]))
}

/** The content of each chunk with its type. */
function chunksOf(file: Buffer): { type: string, content: Buffer }[] {
	const chunks: { type: string, content: Buffer }[] = []
	let at = SIGNATURE.length
	while (chunks.at(-1)?.type !== 'IEND') {
		const start = at + LENGTH_SIZE
		const end = start > file.length ? Infinity : start + TYPE_SIZE + file.readUInt32BE(at)
		if (end + CHECKSUM_SIZE > file.length) {
			throw new PngError('is a PNG cut short')
		}
		if (crc32(file.subarray(start, end)) !== file.readUInt32BE(end)) {
			throw new PngError('is a PNG with a wrong checksum')
		}
		chunks.push({ type: file.toString('latin1', start, start + TYPE_SIZE), content: file.subarray(start + TYPE_SIZE, end) })
		at = end + CHECKSUM_SIZE
	}
	return chunks
}

/** The stored rows of a file, still filtered. */
function unpacked(content: Buffer): Buffer {
	try {
		return inflateSync(content)
	} catch (error) {
		throw new PngError('is a PNG whose pixels cannot be unpacked', { cause: error })
	}
}

/** The picture in a PNG file. */
export function readPng(bytes: Uint8Array): Rgb8 {
	const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	if (!file.subarray(0, SIGNATURE.length).equals(SIGNATURE)) {
		throw new PngError('is no PNG')
	}
	const chunks = chunksOf(file)
	const header = chunks[0]
	if (header?.type !== 'IHDR' || !header.content.subarray(SIZE_LENGTH).equals(FORMAT)) {
		throw new PngError('is not an 8-bit RGB PNG without interlacing')
	}
	const width = header.content.readUInt32BE(0)
	const height = header.content.readUInt32BE(LENGTH_SIZE)
	const stride = width * CHANNELS
	const stored = unpacked(Buffer.concat(chunks.filter(({ type }) => type === 'IDAT').map(({ content }) => content)))
	if (stored.length !== height * (stride + 1)) {
		throw new PngError(`is a PNG whose pixels do not fill ${width} × ${height}`)
	}
	const data = new Uint8Array(height * stride)
	for (let y = 0; y < height; y += 1) {
		const filter = stored[y * (stride + 1)]
		if (!isFilter(filter)) {
			throw new PngError(`is a PNG with the unknown filter type ${filter}`)
		}
		const row = data.subarray(y * stride, (y + 1) * stride)
		const above = data.subarray(Math.max(0, y - 1) * stride, y * stride)
		for (let index = 0; index < stride; index += 1) {
			row[index] = stored[y * (stride + 1) + 1 + index]! + predicted(filter, row, above, index)
		}
	}
	return { width, height, data }
}
