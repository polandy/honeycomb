// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeptTags } from '../../../../src/logic/edit/exif-tiff.ts'

import { describe, expect, it } from 'vitest'
import { isTiff, longField, readExif, shortField, writeExif } from '../../../../src/logic/edit/exif-tiff.ts'
import { buildTiff, bytesOf, fullTiff, GPS, join, text } from '../../../fixtures/edit/export/originals.ts'
import { readTiff } from './exif-reader.ts'

const MAKE = 0x010F
const KEEP: KeptTags = { main: new Set([MAKE, 0x0110]), exif: new Set([0x9003]), gps: new Set([1, 2]) }
const ORDERS = [['little', true], ['big', false]] as const

/** A header and one main directory of raw entries, each of 12 bytes. */
function rawTiff(entries: readonly (readonly [number, number, number, number])[]): Uint8Array {
	const table = entries.flatMap(([tag, type, count, value]) => [...bytesOf(tag, 2, true), ...bytesOf(type, 2, true), ...bytesOf(count, 4, true), ...bytesOf(value, 4, true)])
	return join(text('II'), [42, 0, 8, 0, 0, 0], bytesOf(entries.length, 2, true), table, [0, 0, 0, 0])
}

describe('isTiff', () => {
	it.each([[42], [0x4F52], [0x5352], [0x0055]])('knows the magic number %i in both byte orders', (magic) => {
		expect(isTiff(buildTiff({ littleEndian: true, magic }))).toBe(true)
		expect(isTiff(buildTiff({ littleEndian: false, magic }))).toBe(true)
	})

	it.each(['', 'II', 'IIxx', 'IM*\0', '\x89PNG'])('does not take %j for one', (start) => {
		expect(isTiff(text(start))).toBe(false)
	})
})

describe.each(ORDERS)('a %s endian block', (_order, littleEndian) => {
	it('is read as the kept fields only', () => {
		const block = readExif(fullTiff(littleEndian), KEEP)

		expect(block.littleEndian).toBe(littleEndian)
		expect([...block.main.keys()]).toEqual([MAKE, 0x0110])
		expect(block.main.get(MAKE)).toEqual({ type: 2, value: text('Example Cameras\0') })
		expect([...block.exif.keys()]).toEqual([0x9003])
		expect([...block.gps.keys()]).toEqual([1, 2])
	})

	it('is written in its byte order with ascending tags', () => {
		const written = readTiff(writeExif({
			littleEndian,
			main: new Map([[0x0112, shortField(1, littleEndian)], [MAKE, { type: 2, value: text('Odd\0\0') }]]),
			exif: new Map([[0xA002, longField(70000, littleEndian)]]),
			gps: readExif(fullTiff(littleEndian), KEEP).gps,
		}))

		expect(written.byteOrder).toBe(littleEndian ? 'II' : 'MM')
		expect(written.main.get(0x0112)).toEqual([1])
		expect(written.main.get(MAKE)).toBe('Odd\0')
		expect(written.exif).toEqual(new Map([[0xA002, [70000]]]))
		expect(written.gps).toEqual(new Map(GPS.filter(([tag]) => tag === 1 || tag === 2).map(([tag, , value]) => [tag, value])))
		expect(written.next).toBe(0)
	})
})

describe('writeExif', () => {
	it('writes no pointer to a location that is not there', () => {
		const written = readTiff(writeExif({ littleEndian: true, main: new Map(), exif: new Map([[0xA001, shortField(1, true)]]), gps: new Map() }))

		expect([...written.main.keys()]).toEqual([0x8769])
		expect(written.gps).toBeNull()
	})
})

describe('readExif of a broken block', () => {
	/** The code the read fails with. */
	const failure = (bytes: Uint8Array): unknown => {
		try {
			return readExif(bytes, KEEP)
		} catch (error) {
			return (error as { code?: unknown }).code
		}
	}

	it('names a block that ends inside its header', () => {
		expect(failure(text('II*\0\0\0\0'))).toBe('truncated')
	})

	it('names a block that is no TIFF structure', () => {
		expect(failure(text('not a TIFF block'))).toBe('malformed')
	})

	// spec: EDIT-008.9
	it.each([
		['a main directory outside', join(text('II'), [42, 0], bytesOf(9999, 4, true))],
		['a main directory at the last byte', join(text('II'), [42, 0], bytesOf(9, 4, true), [0, 0])],
		['a directory longer than the block', join(text('II'), [42, 0, 8, 0, 0, 0], bytesOf(500, 2, true), [0, 0, 0, 0])],
		['a sub-directory outside', rawTiff([[0x8769, 4, 1, 9999]])],
		['a kept value outside', rawTiff([[MAKE, 2, 20, 9999]])],
		['a kept value that ends outside', rawTiff([[MAKE, 2, 0xFFFFFFFF, 8]])],
	])('names %s', (_case, bytes) => {
		expect(failure(bytes)).toBe('offset-outside')
	})

	// spec: EDIT-008.9
	it.each([
		['the main directory', rawTiff([[0x8769, 4, 1, 8]])],
		['the EXIF directory', join(rawTiff([[0x8769, 4, 1, 38], [0x8825, 4, 1, 38]]), [0, 0, 0, 0, 0, 0])],
	])('names a pointer back to %s', (_case, bytes) => {
		expect(failure(bytes)).toBe('pointer-loop')
	})

	it('takes the offset 0 for no directory', () => {
		expect(readExif(rawTiff([[0x8769, 4, 1, 0], [0x8825, 4, 1, 0]]), KEEP)).toEqual({ littleEndian: true, main: new Map(), exif: new Map(), gps: new Map() })
	})

	it('skips what it does not keep, wherever that points', () => {
		expect(readExif(rawTiff([[0x927C, 7, 5000, 9999], [0x0110, 2, 2, 0x41]]), KEEP).main).toEqual(new Map([[0x0110, { type: 2, value: text('A\0') }]]))
	})

	it.each([['of an unknown type', 99, 1], ['without a value', 2, 0]])('skips a field %s', (_case, type, count) => {
		expect(readExif(rawTiff([[MAKE, type, count, 0]]), KEEP).main).toEqual(new Map())
	})
})
