// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { EXPOSURE_ID, PARAMS } from '../schema.ts'

/** Where highlights start to roll off instead of clipping. */
const KNEE = 0.8

/** Exposure of a rendered picture: a gain in stops, with a soft shoulder that ends at white. */
export const exposure: Adjustment = {
	id: EXPOSURE_ID,
	group: 'light',
	domain: 'linear',
	inputs: ['rendered'],
	params: PARAMS.filter((spec) => spec.id === EXPOSURE_ID),
	needs: [],
	glsl: `
		float gain = exp2(exposure);
		float top = (max(gain, 1.0) - ${KNEE}) / (1.0 - ${KNEE});
		vec3 over = max(c * gain - ${KNEE}, 0.0) / (1.0 - ${KNEE});
		return min(c * gain, ${KNEE}) + (1.0 - ${KNEE}) * over * (1.0 + over / (top * top)) / (1.0 + over);`,
	reference(rgb, { exposure: stops = 0 }) {
		const gain = 2 ** stops
		const top = (Math.max(gain, 1) - KNEE) / (1 - KNEE)
		return perChannel(rgb, (c) => {
			const over = Math.max(c * gain - KNEE, 0) / (1 - KNEE)
			return Math.min(c * gain, KNEE) + (1 - KNEE) * over * (1 + over / (top * top)) / (1 + over)
		})
	},
}
