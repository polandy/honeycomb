// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { BLACKS_ID, PARAMS, WHITES_ID } from '../schema.ts'

/** How far white and black move at the full slider. */
export const WHITE_REACH = 0.2
export const BLACK_REACH = 0.14

/** Whites and Blacks: moves of the end points that fade out towards the mid-tones. */
export const endPoints: Adjustment = {
	id: 'endPoints',
	group: 'light',
	domain: 'gamma',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === WHITES_ID || spec.id === BLACKS_ID),
	needs: [],
	glsl: `
		vec3 w = c + whites / 100.0 * ${WHITE_REACH} * c * c * c;
		vec3 away = 1.0 - clamp(w, 0.0, 1.0);
		return w + blacks / 100.0 * ${BLACK_REACH} * away * away * away * away;`,
	reference(rgb, { whites = 0, blacks = 0 }) {
		return perChannel(rgb, (c) => {
			const w = c + whites / 100 * WHITE_REACH * c * c * c
			const away = 1 - Math.min(1, Math.max(0, w))
			return w + blacks / 100 * BLACK_REACH * away * away * away * away
		})
	},
}
