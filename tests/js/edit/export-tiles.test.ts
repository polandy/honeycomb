// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { tilesOf } from '../../../src/edit/export-tiles.ts'

describe('the tiles of a picture', () => {
	// spec: EDIT-008.10
	it.each([
		['one for a picture that fits', { width: 7, height: 5 }, { width: 7, height: 5 }, [[0, 0, 7, 5]]],
		['one for a single pixel', { width: 1, height: 1 }, { width: 4, height: 4 }, [[0, 0, 1, 1]]],
		['smaller at the right and the bottom', { width: 7, height: 5 }, { width: 4, height: 3 }, [[0, 0, 4, 3], [4, 0, 3, 3], [0, 3, 4, 2], [4, 3, 3, 2]]],
		['equal where the picture is a multiple', { width: 8, height: 3 }, { width: 4, height: 3 }, [[0, 0, 4, 3], [4, 0, 4, 3]]],
	])('are %s', (_what, picture, tile, expected) => {
		expect(tilesOf(picture, tile).map(({ left, top, width, height }) => [left, top, width, height])).toEqual(expected)
	})
})
