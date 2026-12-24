// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../logic/edit/schema.ts'

import { flip, turn } from '../logic/edit/geometry.ts'
import { flipOrientation, rotateOrientation } from '../logic/orientation.ts'

const QUARTERS = [0, 1, 2, 3] as const
const RIGHT = 'right'

/** A crop drawn on the photo in one orientation, on the photo in another one. */
export function reorientedCrop(crop: Crop | null, from: number, to: number): Crop | null {
	if (crop === null || from === to) {
		return crop
	}
	const ways = [{ crop, orientation: from }, { crop: flip(crop), orientation: flipOrientation(from) }]
		.flatMap((start) => QUARTERS.map((quarters) => Array.from({ length: quarters }).reduce<typeof start>((way) => ({ crop: turn(way.crop, RIGHT), orientation: rotateOrientation(way.orientation, RIGHT) }), start)))
	// The two starts and their quarter turns are all eight orientations.
	return ways.find((way) => way.orientation === to)!.crop
}
