// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { MARKER_STATES, markerState } from '../../../src/logic/file-marker.ts'
import { fileKind } from '../../../src/logic/pair-badge.ts'
import { listingEntry, pictureOf, picturesOf } from './listing-entries.ts'

const kindOf = (paths: string[], keepRaw = false) => fileKind(pictureOf(...paths.map((path, index) => listingEntry(index + 1, path))), keepRaw)

describe('markerState', () => {
	it('lists the five states in the legend\'s order', () => {
		expect(MARKER_STATES).toEqual(['pair', 'keep', 'jpg', 'raw', 'queue'])
	})

	it.each([
		['a pair', ['/A/IMG_1.CR3', '/A/IMG_1.JPG'], false, false, 'pair'],
		['a HEIC pair', ['/A/IMG_1.DNG', '/A/IMG_1.HIF'], false, false, 'pair'],
		['a pair marked Keep RAW', ['/A/IMG_1.CR3', '/A/IMG_1.JPG'], true, false, 'keep'],
		['a JPEG only', ['/A/IMG_1.jpeg'], false, false, 'jpg'],
		['a JPEG only marked Keep RAW', ['/A/IMG_1.jpeg'], true, false, 'jpg'],
		['a RAW only', ['/A/IMG_1.NEF'], false, false, 'raw'],
		['a RAW only marked Keep RAW', ['/A/IMG_1.NEF'], true, false, 'keep'],
		['a pair the removal queues', ['/A/IMG_1.CR3', '/A/IMG_1.JPG'], false, true, 'queue'],
	// spec: GRID-001.37
	])('names %s', (_case, paths, keepRaw, queued, state) => {
		expect(markerState(kindOf(paths, keepRaw), queued)).toBe(state)
	})

	// spec: GRID-001.37
	it('does not change for an ambiguous name: its two files stay singles', () => {
		const [first, second] = picturesOf([listingEntry(4, '/A/x.jpg'), listingEntry(5, '/A/X.JPG')])

		expect(first!.ambiguous).toBe(true)
		expect([first, second].map((picture) => markerState(fileKind(picture!, false)))).toEqual(['jpg', 'jpg'])
	})
})
