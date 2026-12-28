// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, Rgb } from '../schema.ts'

import { GLSL_LUMA, luminance, perChannel } from '../colour.ts'
import { INCREMENTAL_TEMPERATURE_ID, INCREMENTAL_TINT_ID, PARAMS } from '../schema.ts'

/** The strength of the blue-yellow and of the green-magenta axis, as exponents of the gains. */
const TEMP_STRENGTH = 0.4
const TINT_STRENGTH = 0.25
/** Red and blue each take this share of the tint move, against green. */
const TINT_OPPOSITE = 0.5
/** Temp moves red and blue apart by its exponent twice: one up, one down. */
const TEMP_SPAN = 2
const SLIDER_FULL = 100

/** The increments, off their steps and unclamped, that turn a colour in linear light into a grey. */
export function greyingIncrements(rgb: Rgb): { readonly temperature: number, readonly tint: number } {
	const [r, g, b] = rgb
	const warm = -Math.log(r / b) / TEMP_SPAN
	const magenta = Math.log(g / Math.sqrt(r * b)) / (1 + TINT_OPPOSITE)
	return { temperature: warm / TEMP_STRENGTH * SLIDER_FULL, tint: magenta / TINT_STRENGTH * SLIDER_FULL }
}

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
		vec3 gained = c * exp(vec3(warm + magenta * ${TINT_OPPOSITE}, -magenta, -warm + magenta * ${TINT_OPPOSITE}));
		float after = dot(gained, ${GLSL_LUMA});
		return after > 0.0 ? gained * (dot(c, ${GLSL_LUMA}) / after) : c;`,
	reference(rgb, { incrementalTemperature = 0, incrementalTint = 0 }) {
		const warm = incrementalTemperature / 100 * TEMP_STRENGTH
		const magenta = incrementalTint / 100 * TINT_STRENGTH
		const [r, g, b] = rgb
		const gained = [r * Math.exp(warm + magenta * TINT_OPPOSITE), g * Math.exp(-magenta), b * Math.exp(-warm + magenta * TINT_OPPOSITE)] as const
		const after = luminance(gained)
		if (after <= 0) {
			return rgb
		}
		const keep = luminance(rgb) / after
		return perChannel(gained, (c) => c * keep)
	},
}
