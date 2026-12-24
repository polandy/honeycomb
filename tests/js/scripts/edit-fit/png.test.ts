// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Buffer } from 'node:buffer'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PNG_FILTERS, readPng, writePng } from '../../../../scripts/edit-fit/png.ts'

const WIDTH = 7
const HEIGHT = 5
/** Values that wrap around in every filter. */
const picture = {
	width: WIDTH,
	height: HEIGHT,
	data: Uint8Array.from({ length: WIDTH * HEIGHT * 3 }, (_, index) => (index * 97 + (index % 11) * 53) % 256),
}

/** Where the type of the first chunk after the header starts: signature 8, IHDR 25, length 4. */
const DATA_AT = 8 + 25 + 4

/** The filter byte of each row of a written file, which holds one data chunk. */
function filtersIn(png: Uint8Array): number[] {
	const length = Buffer.from(png).readUInt32BE(DATA_AT - 4)
	const rows = inflateSync(png.subarray(DATA_AT + 4, DATA_AT + 4 + length))
	return Array.from({ length: HEIGHT }, (_, row) => rows[row * (WIDTH * 3 + 1)]!)
}

describe('png', () => {
	it.each(PNG_FILTERS)('reads back what it writes with the filter type %i', (filter) => {
		const png = writePng(picture, filter)

		expect(filtersIn(png)).toEqual(Array.from({ length: HEIGHT }, () => filter))
		expect(readPng(png)).toEqual(picture)
	})

	it('covers the five filter types and uses Paeth by itself', () => {
		expect(PNG_FILTERS).toEqual([0, 1, 2, 3, 4])
		expect(filtersIn(writePng(picture))).toEqual(Array.from({ length: HEIGHT }, () => 4))
	})

	it('reads a file another program wrote', () => {
		// 2 × 1, red and blue, by ImageMagick.
		const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVQI12P4z8DAwPAfAAcAAf921adgAAAAAElFTkSuQmCC', 'base64')

		expect(readPng(png)).toEqual({ width: 2, height: 1, data: Uint8Array.of(255, 0, 0, 0, 0, 255) })
	})

	it.each([
		['text', () => new TextEncoder().encode('not a picture at all'), 'no PNG'],
		['an empty file', () => new Uint8Array(), 'no PNG'],
		['a file cut short', () => writePng(picture).subarray(0, 60), 'cut short'],
		['a flipped byte', () => writePng(picture).map((byte, index) => index === DATA_AT + 9 ? byte ^ 1 : byte), 'checksum'],
	])('refuses %s', (_name, bytes, reason) => {
		expect(() => readPng(bytes())).toThrow(reason)
	})

	it('refuses a picture that is not 8-bit RGB', () => {
		const grey = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVQI12OoBwAAgQCAeRpLCAAAAABJRU5ErkJggg==', 'base64')

		expect(() => readPng(grey)).toThrow('8-bit RGB')
	})
})
