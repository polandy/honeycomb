// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { GLSL_LUMA, luminance } from '../colour.ts'

/** Black and white: the grey of the luminance while the edit's field is on. */
export const grayscale: Adjustment = {
	id: 'grayscale',
	group: 'colour',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: [],
	needs: [],
	glsl: `
		return x.grayscale ? vec3(dot(c, ${GLSL_LUMA})) : c;`,
	reference(rgb, _values, { grayscale }) {
		if (!grayscale) {
			return rgb
		}
		const value = luminance(rgb)
		return [value, value, value]
	},
}
