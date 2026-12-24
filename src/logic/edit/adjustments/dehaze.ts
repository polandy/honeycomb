// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { DEHAZE_ID, PARAMS } from '../schema.ts'

/** The share of the haze the full slider removes. */
const STRENGTH = 0.7
/** The transmission stays between these, so that nothing divides by a near zero. */
const THINNEST = 0.25
const THICKEST = 2.5

/** Dehaze: stretches the distance from the airlight by the haze over the pixel, or shrinks it. */
export const dehaze: Adjustment = {
	id: DEHAZE_ID,
	group: 'effects',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === DEHAZE_ID),
	needs: ['darkChannel', 'airlight'],
	glsl: `
		float transmission = clamp(1.0 - ${STRENGTH} * dehaze / 100.0 * x.darkChannel, ${THINNEST}, ${THICKEST});
		return transmission == 1.0 ? c : max((c - x.airlight) / transmission + x.airlight, 0.0);`,
	reference(rgb, { dehaze: amount = 0 }, { aux: { darkChannel, airlight } }) {
		if (typeof darkChannel !== 'number' || typeof airlight !== 'object') {
			throw new Error(`The stage ${DEHAZE_ID} needs darkChannel and airlight.`)
		}
		const transmission = Math.min(THICKEST, Math.max(THINNEST, 1 - STRENGTH * amount / 100 * darkChannel))
		const clear = (c: number, air: number) => Math.max((c - air) / transmission + air, 0)
		return transmission === 1 ? rgb : [clear(rgb[0], airlight[0]), clear(rgb[1], airlight[1]), clear(rgb[2], airlight[2])]
	},
}
