// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TurnDirection } from '../logic/orientation.ts'

import { flipOrientation, normalOrientation, orientationOf, rotateOrientation } from '../logic/orientation.ts'

/** The ids of the settings that belong to the photo's orientation, not to its edit. */
export const [ROTATE_ID, FLIP_ID] = Object.keys({ rotate: null, flip: null }) as [string, string] // cast: the two keys, not strings, as an event of the loupe has the same name

/** How an orientation shows the stored photo: mirrored left to right, then turned right by quarters. */
interface TurnParts {
	readonly mirrored: boolean
	readonly quarters: number
}

const RIGHT: TurnDirection = 'right'
const QUARTERS = [0, 1, 2, 3]
const EVERY: readonly TurnParts[] = [false, true].flatMap((mirrored) => QUARTERS.map((quarters) => ({ mirrored, quarters })))

/** The EXIF orientation of a mirror and its quarter turns. */
export function orientationFrom({ mirrored, quarters }: TurnParts): number {
	const upright = mirrored ? flipOrientation(normalOrientation()) : normalOrientation()
	return QUARTERS.slice(0, quarters).reduce((turned) => rotateOrientation(turned, RIGHT), upright)
}

/** The mirror and the quarter turns of an EXIF orientation. */
export function turnParts(orientation: number): TurnParts {
	return EVERY.find((parts) => orientationFrom(parts) === orientationOf(orientation))!
}
