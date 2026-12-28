// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { isPairable } from '../../../src/selection-folders/tag-pictures.ts'

describe('isPairable', () => {
	// spec: SELFOLDERS-005.14
	it('knows the extensions of the pairing in any case, and no TIFF or PNG', () => {
		expect(['/a/1.JPG', '/a/1.dng', '/a/1.tif', '/a/1.png', '/a/none'].map((path) => isPairable(path, DEFAULT_PAIRING_SETTINGS))).toEqual([true, true, false, false, false])
	})
})
