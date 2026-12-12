// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { sidecarValues } from '../../../../src/logic/xmp/decision.ts'
import { writeOrientation } from '../../../../src/logic/xmp/merge.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { CANONICAL_TIME, fixtureBytes, fixtureText } from './xmp-builders.ts'

const orientationOf = (bytes: Uint8Array) => sidecarValues(readXmp(bytes)).orientation

describe('the orientation of a sidecar', () => {
	// spec: LOUPE-004.3
	it('is read from tiff:Orientation as digiKam writes it', () => {
		expect(orientationOf(fixtureBytes('digikam-rotated.xmp'))).toBe(6)
	})

	// spec: LOUPE-004.3
	it.each(['canonical.xmp', 'digikam.xmp', 'darktable.xmp', 'lightroom.xmp'])('is none in %s, which states no orientation', (name) => {
		expect(orientationOf(fixtureBytes(name))).toBeNull()
	})

	// spec: LOUPE-004.3
	it.each([['0'], ['9'], ['abc'], ['6.5'], ['']])('is none for the value "%s"', (value) => {
		const bytes = new TextEncoder().encode(fixtureText('digikam-rotated.xmp').replace('tiff:Orientation="6"', `tiff:Orientation="${value}"`))

		expect(orientationOf(bytes)).toBeNull()
	})
})

describe('writeOrientation', () => {
	// spec: LOUPE-004.3
	it('writes a new sidecar that reads back its orientation and states no decision', () => {
		const bytes = writeOrientation(null, 8, CANONICAL_TIME)

		expect(orientationOf(bytes)).toBe(8)
		expect(sidecarValues(readXmp(bytes))).toEqual({ rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: 8 })
	})

	// spec: LOUPE-004.3
	it.each([1, 2, 3, 4, 5, 6, 7, 8])('round-trips orientation %s through a sidecar digiKam wrote, keeping its other properties', (orientation) => {
		const written = writeOrientation(fixtureBytes('digikam-rotated.xmp'), orientation, CANONICAL_TIME)
		const values = sidecarValues(readXmp(written))

		expect(values.orientation).toBe(orientation)
		expect(values).toMatchObject({ rating: 2, flag: 'picked' })
	})

	// spec: LOUPE-004.3
	it('adds the orientation to a sidecar without one and keeps its decision, tags and label', () => {
		const written = writeOrientation(fixtureBytes('digikam.xmp'), 3, CANONICAL_TIME)

		expect(sidecarValues(readXmp(written))).toEqual({ ...sidecarValues(readXmp(fixtureBytes('digikam.xmp'))), orientation: 3 })
		expect(new TextDecoder().decode(written)).toContain('Places/Lisbon')
	})

	// spec: LOUPE-004.3
	it('patches only the orientation of a sidecar that has one', () => {
		const before = fixtureText('digikam-rotated.xmp')
		const after = new TextDecoder().decode(writeOrientation(fixtureBytes('digikam-rotated.xmp'), 3, CANONICAL_TIME))

		expect(after).toBe(before.replace('tiff:Orientation="6"', 'tiff:Orientation="3"'))
	})

	// spec: LOUPE-004.3
	it.each([0, 9, 1.5, Number.NaN])('refuses the orientation %s', (orientation) => {
		expect(() => writeOrientation(null, orientation, CANONICAL_TIME)).toThrow(/orientation/)
	})
})
