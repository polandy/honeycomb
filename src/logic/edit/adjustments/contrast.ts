// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { CONTRAST_ID, PARAMS } from '../schema.ts'

/** The mid-grey the curve turns around. */
const PIVOT = 0.46
/** The exponent at full contrast, as a power of two. */
const STRENGTH = 0.7

/** Contrast: an S-curve around mid-grey that keeps black and white in place. */
export const contrast: Adjustment = {
	id: CONTRAST_ID,
	group: 'light',
	domain: 'gamma',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === CONTRAST_ID),
	needs: [],
	glsl: `
		float power = exp2(contrast / 100.0 * ${STRENGTH});
		vec3 dark = ${PIVOT} * pow(c / ${PIVOT}, vec3(power));
		vec3 bright = 1.0 - (1.0 - ${PIVOT}) * pow((1.0 - c) / (1.0 - ${PIVOT}), vec3(power));
		return mix(dark, bright, step(${PIVOT}, c));`,
	reference(rgb, { contrast: amount = 0 }) {
		const power = 2 ** (amount / 100 * STRENGTH)
		return perChannel(rgb, (c) => c < PIVOT
			? PIVOT * (c / PIVOT) ** power
			: 1 - (1 - PIVOT) * ((1 - c) / (1 - PIVOT)) ** power)
	},
}
