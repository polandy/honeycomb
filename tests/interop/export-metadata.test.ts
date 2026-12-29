// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { withMetadata } from '../../src/logic/edit/export-metadata.ts'
import { buildJpeg, buildRaf, buildTiff, fullCr3, fullJpeg, fullTiff, JFIF, MAIN } from '../fixtures/edit/export/originals.ts'

const SIZE = { width: 24, height: 16 }
const ENCODED = buildJpeg(SIZE.width, SIZE.height, [JFIF])
const work = mkdtempSync(join(tmpdir(), 'honeycomb-export-interop-'))
let written = 0

afterAll(() => {
	rmSync(work, { recursive: true })
})

/** ExifTool's reading of the copy, every group, with its warnings and errors. */
function readCopy(original: Uint8Array, removeLocation = false): Record<string, unknown> {
	written += 1
	const file = join(work, `${written}.jpg`)
	writeFileSync(file, withMetadata(ENCODED, original, { size: SIZE, removeLocation }))
	const [reading] = JSON.parse(execFileSync('exiftool', ['-j', '-a', '-G1', '-n', file], { encoding: 'utf8' })) as Record<string, unknown>[]
	return reading!
}

/** The tags of a reading that name a problem. */
function problems(reading: Record<string, unknown>): string[] {
	return Object.keys(reading).filter((key) => /(?:Warning|Error)$/.test(key))
}

const CAPTURE = {
	'File:ImageWidth': 24,
	'File:ImageHeight': 16,
	'IFD0:Make': 'Example Cameras',
	'IFD0:Model': 'Model One',
	'IFD0:Orientation': 1,
	'ExifIFD:DateTimeOriginal': '2026:05:06 07:08:09',
	'ExifIFD:OffsetTimeOriginal': '+02:00',
	'ExifIFD:ExposureTime': 0.004,
	'ExifIFD:FNumber': 2.8,
	'ExifIFD:ISO': 400,
	'ExifIFD:FocalLength': 50,
	'ExifIFD:LensModel': 'Lens 50mm F1.8',
	'ExifIFD:ColorSpace': 1,
	'ExifIFD:ExifImageWidth': 24,
	'ExifIFD:ExifImageHeight': 16,
}

describe('ExifTool reads the metadata of an exported copy', () => {
	// spec: EDIT-008.8
	it.each([
		['a little endian JPEG', fullJpeg(true)],
		['a big endian JPEG', fullJpeg(false)],
		['a RAW header', fullTiff(true)],
		['a RAF', buildRaf(fullJpeg(true))],
		['a CR3', fullCr3(true)],
	])('of %s without a warning', (_case, original) => {
		const reading = readCopy(original)

		expect(problems(reading)).toEqual([])
		expect(reading).toMatchObject({ ...CAPTURE, 'GPS:GPSLatitude': 0.5, 'GPS:GPSLongitude': 0.5 })
		expect(Object.keys(reading).filter((key) => /^(?:XMP|IFD1|MakerNotes)/.test(key))).toEqual([])
	})

	// spec: EDIT-008.8
	it('with the location removed', () => {
		const reading = readCopy(fullJpeg(true), true)

		expect(problems(reading)).toEqual([])
		expect(reading).toMatchObject(CAPTURE)
		expect(Object.keys(reading).filter((key) => key.includes('GPS'))).toEqual([])
	})

	// spec: EDIT-008.8
	it('of an original without EXIF', () => {
		const reading = readCopy(buildJpeg(8, 8))

		expect(problems(reading)).toEqual([])
		expect(reading).toMatchObject({ 'ExifIFD:ColorSpace': 1, 'File:ImageWidth': 24 })
		expect(Object.keys(reading).filter((key) => /^(?:IFD0|ExifIFD|GPS):/.test(key))).toEqual(['ExifIFD:ColorSpace'])
	})

	it('of an original above 64 KB', () => {
		const reading = readCopy(buildTiff({ littleEndian: true, main: [...MAIN.filter(([tag]) => tag !== 0x013B), [0x013B, 2, 'x'.repeat(70000)]] }))

		expect(problems(reading)).toEqual([])
		expect(reading).toMatchObject({ 'IFD0:Make': 'Example Cameras' })
		expect(reading).not.toHaveProperty(['IFD0:Artist'])
	})
})
