// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { perChannel } from '../colour.ts'
import { PARAMS, SHARPENING_ID } from '../schema.ts'

const ID = 'sharpen'
/** The slider's end, and how much of the difference from the neighbours it adds there. */
const FULL = 150
const STRENGTH = 1.5

/** Sharpening: the source's difference from the mean of its four neighbours. */
export const sharpen: Adjustment = {
	id: ID,
	group: 'detail',
	domain: 'gamma',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === SHARPENING_ID),
	needs: [],
	glsl: `
		return c + sharpening / ${FULL}.0 * ${STRENGTH} * (x.luminance - x.neighbours);`,
	reference(rgb, { sharpening: amount = 0 }, { luminance, neighbours }) {
		if (luminance === undefined || neighbours === undefined) {
			throw new Error(`The stage ${ID} needs the luminance and the neighbours.`)
		}
		return perChannel(rgb, (c) => c + amount / FULL * STRENGTH * (luminance - neighbours))
	},
}
