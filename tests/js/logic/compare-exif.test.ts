// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExifFacts } from '../../../src/logic/compare-exif.ts'

import { describe, expect, it } from 'vitest'
import { exifRows, pictureFacts } from '../../../src/logic/compare-exif.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'

const EXPOSURE = { exposureTime: 1 / 250, focalLength: 50, focalLength35: 75, aperture: 2.8, iso: 400 }
const A: ExifFacts = { captureTime: 100, exposure: EXPOSURE, camera: 'Canon EOS R6' }
const time = (seconds: number) => `t${seconds}`

describe('exifRows', () => {
	// spec: SERIES-010.11
	it('marks the rows that differ and leaves equal ones unmarked', () => {
		const rows = exifRows(A, { ...A, captureTime: 101, exposure: { ...EXPOSURE, exposureTime: 1 / 60 } }, time)

		expect(rows).toEqual([
			{ id: 'time', values: ['t100', 't101'], differs: true },
			{ id: 'exposure', values: ['1/250 s', '1/60 s'], differs: true },
			{ id: 'aperture', values: ['f/2.8', 'f/2.8'], differs: false },
			{ id: 'iso', values: ['ISO 400', 'ISO 400'], differs: false },
			{ id: 'focal', values: ['50 mm', '50 mm'], differs: false },
			{ id: 'camera', values: ['Canon EOS R6', 'Canon EOS R6'], differs: false },
		])
	})

	// spec: SERIES-010.11
	it('reads an unknown value as a dash, which differs from a known one', () => {
		const none: ExifFacts = { captureTime: null, exposure: null, camera: null }
		const rows = exifRows(none, { ...none, exposure: { ...EXPOSURE, iso: null } }, time)

		expect(rows.map(({ values }) => values[0])).toEqual(['—', '—', '—', '—', '—', '—'])
		expect(rows.filter(({ differs }) => differs).map(({ id }) => id)).toEqual(['exposure', 'aperture', 'focal'])
	})
})

describe('pictureFacts', () => {
	// spec: SERIES-010.11
	it('takes the RAW member\'s facts first, else the JPEG\'s', () => {
		const picture = pictureOf(
			listingEntry(1, '/Trip/A.NEF', { captureTime: null, camera: null }),
			listingEntry(2, '/Trip/A.JPG', { captureTime: 50, camera: 'Nikon Z6', exposure: EXPOSURE }),
		)

		expect(pictureFacts(picture)).toEqual({ captureTime: 50, exposure: EXPOSURE, camera: 'Nikon Z6' })
	})
})
