// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { GLSL_LUMA, luminance, perChannel } from '../colour.ts'
import { PARAMS, SATURATION_ID, VIBRANCE_ID } from '../schema.ts'

/** Below this brightest channel a pixel has no saturation to speak of. */
const BLACK = 0.0001

/** Vibrance and Saturation: the distance from the luminance, scaled more for a dull colour by Vibrance. */
export const vibrance: Adjustment = {
	id: VIBRANCE_ID,
	group: 'colour',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === VIBRANCE_ID || spec.id === SATURATION_ID),
	needs: [],
	glsl: `
		if (x.grayscale) return c;
		float high = max(c.r, max(c.g, c.b));
		float low = min(c.r, min(c.g, c.b));
		float chroma = high > ${BLACK} ? (high - low) / high : 0.0;
		float factor = (1.0 + vibrance / 100.0 * (1.0 - chroma)) * (1.0 + saturation / 100.0);
		float grey = dot(c, ${GLSL_LUMA});
		return factor == 1.0 ? c : max(grey + (c - grey) * factor, 0.0);`,
	reference(rgb, { vibrance: boost = 0, saturation = 0 }, { grayscale }) {
		if (grayscale) {
			return rgb
		}
		const high = Math.max(...rgb)
		const low = Math.min(...rgb)
		const chroma = high > BLACK ? (high - low) / high : 0
		const factor = (1 + boost / 100 * (1 - chroma)) * (1 + saturation / 100)
		const grey = luminance(rgb)
		return factor === 1 ? rgb : perChannel(rgb, (c) => Math.max(grey + (c - grey) * factor, 0))
	},
}
