// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { DEHAZE_ID, PARAMS } from '../schema.ts'
import { whiteBalance } from './white-balance.ts'

/** The share of the haze the full slider removes. */
const STRENGTH = 0.7
/** The transmission stays between these, so that nothing divides by a near zero. */
const THINNEST = 0.25
const THICKEST = 2.5

/** Dehaze: stretches the distance from the white-balanced airlight by the haze over the pixel, or shrinks it. */
export const dehaze: Adjustment = {
	id: DEHAZE_ID,
	group: 'effects',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === DEHAZE_ID),
	needs: ['darkChannel', 'airlight'],
	glsl: `
		float transmission = clamp(1.0 - ${STRENGTH} * dehaze / 100.0 * x.darkChannel, ${THINNEST}, ${THICKEST});
		vec3 air = hc_whiteBalance(x.airlight, x);
		return transmission == 1.0 ? c : max((c - air) / transmission + air, 0.0);`,
	reference(rgb, values, ctx) {
		const { dehaze: amount = 0 } = values
		const { darkChannel, airlight } = ctx.aux
		if (typeof darkChannel !== 'number' || typeof airlight !== 'object') {
			throw new Error(`The stage ${DEHAZE_ID} needs darkChannel and airlight.`)
		}
		const transmission = Math.min(THICKEST, Math.max(THINNEST, 1 - STRENGTH * amount / 100 * darkChannel))
		const air = whiteBalance.reference(airlight, values, ctx)
		const clear = (c: number, a: number) => Math.max((c - a) / transmission + a, 0)
		return transmission === 1 ? rgb : [clear(rgb[0], air[0]), clear(rgb[1], air[1]), clear(rgb[2], air[2])]
	},
}
