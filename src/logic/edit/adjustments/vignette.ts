// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { VIGNETTE_COMPANIONS } from '../crs-values.ts'
import { PARAMS, VIGNETTE_ID, VIGNETTE_REST } from '../schema.ts'
import { smoothstep } from './tone-regions.ts'

/** Stops at a corner with the full slider, darkening and brightening. */
const DARKEN = 2.5
const BRIGHTEN = 1.5
/** How far the falloff reaches at Feather 0. */
const HARDEST = 0.25
/** The distance of a corner from the centre, where an edge is 1. */
const CORNER = Math.SQRT2

/** Vignette: a gain that grows from the centre of the crop to its corners. */
export const vignette: Adjustment = {
	id: VIGNETTE_ID,
	group: 'effects',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === VIGNETTE_ID || spec.parent === VIGNETTE_ID),
	needs: [],
	glsl: `
		float middle = vignetteMidpoint / 100.0;
		float feather = vignetteFeather / 100.0;
		float radius = min(length(x.frame) / ${CORNER}, 1.0);
		float weight = smoothstep(middle * (1.0 - feather), middle + feather * (1.0 - middle) + ${HARDEST}, radius);
		return c * exp2((vignette < 0.0 ? ${DARKEN} : ${BRIGHTEN}) * vignette / 100.0 * weight);`,
	reference(rgb, { vignette: amount = 0, vignetteMidpoint = VIGNETTE_REST, vignetteFeather = VIGNETTE_REST }, { frame }) {
		if (frame === undefined) {
			throw new Error(`The stage ${VIGNETTE_ID} needs the place in the crop.`)
		}
		const middle = vignetteMidpoint / 100
		const feather = vignetteFeather / 100
		const radius = Math.min(Math.hypot(frame.x, frame.y) / CORNER, 1)
		const weight = smoothstep(middle * (1 - feather), middle + feather * (1 - middle) + HARDEST, radius)
		const gain = 2 ** ((amount < 0 ? DARKEN : BRIGHTEN) * amount / 100 * weight)
		return perChannel(rgb, (c) => c * gain)
	},
	companions({ vignette: amount = 0 }) {
		return amount === 0 ? new Map() : VIGNETTE_COMPANIONS
	},
}
