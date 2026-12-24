// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { GLSL_LUMA, luminance, perChannel } from '../colour.ts'
import { INCREMENTAL_TEMPERATURE_ID, INCREMENTAL_TINT_ID, PARAMS } from '../schema.ts'

/** The strength of the blue-yellow and of the green-magenta axis, as exponents of the gains. */
export const TEMP_STRENGTH = 0.4
export const TINT_STRENGTH = 0.25

/** Temp and Tint of a rendered picture: channel gains in linear light that keep each pixel's luminance. */
export const whiteBalance: Adjustment = {
	id: 'whiteBalance',
	group: 'colour',
	domain: 'linear',
	inputs: ['rendered'],
	params: PARAMS.filter((spec) => spec.id === INCREMENTAL_TEMPERATURE_ID || spec.id === INCREMENTAL_TINT_ID),
	needs: [],
	glsl: `
		float warm = incrementalTemperature / 100.0 * ${TEMP_STRENGTH};
		float magenta = incrementalTint / 100.0 * ${TINT_STRENGTH};
		vec3 gained = c * exp(vec3(warm + magenta / 2.0, -magenta, -warm + magenta / 2.0));
		float after = dot(gained, ${GLSL_LUMA});
		return after > 0.0 ? gained * (dot(c, ${GLSL_LUMA}) / after) : c;`,
	reference(rgb, { incrementalTemperature = 0, incrementalTint = 0 }) {
		const warm = incrementalTemperature / 100 * TEMP_STRENGTH
		const magenta = incrementalTint / 100 * TINT_STRENGTH
		const [r, g, b] = rgb
		const gained = [r * Math.exp(warm + magenta / 2), g * Math.exp(-magenta), b * Math.exp(-warm + magenta / 2)] as const
		const after = luminance(gained)
		if (after <= 0) {
			return rgb
		}
		const keep = luminance(rgb) / after
		return perChannel(gained, (c) => c * keep)
	},
}
