// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { CLARITY_ID, PARAMS, TEXTURE_ID } from '../schema.ts'

const ID = 'localContrast'
/** How much of the difference from each blur the full slider adds. */
const TEXTURE_STRENGTH = 1.4
const CLARITY_STRENGTH = 0.9

/** Texture and Clarity: the source's difference from its small blur, and from its large one in the mid-tones. */
export const localContrast: Adjustment = {
	id: ID,
	group: 'effects',
	domain: 'gamma',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === TEXTURE_ID || spec.id === CLARITY_ID),
	needs: ['blurSmall', 'blurLarge'],
	glsl: `
		float side = 2.0 * x.luminance - 1.0;
		float fine = texture / 100.0 * ${TEXTURE_STRENGTH} * (x.luminance - x.blurSmall);
		float broad = clarity / 100.0 * ${CLARITY_STRENGTH} * (x.luminance - x.blurLarge) * (1.0 - side * side);
		return c + (fine + broad);`,
	reference(rgb, { texture = 0, clarity = 0 }, { luminance, aux: { blurSmall, blurLarge } }) {
		if (luminance === undefined || typeof blurSmall !== 'number' || typeof blurLarge !== 'number') {
			throw new Error(`The stage ${ID} needs the luminance, blurSmall and blurLarge.`)
		}
		const side = 2 * luminance - 1
		const fine = texture / 100 * TEXTURE_STRENGTH * (luminance - blurSmall)
		const broad = clarity / 100 * CLARITY_STRENGTH * (luminance - blurLarge) * (1 - side * side)
		return perChannel(rgb, (c) => c + (fine + broad))
	},
}
