// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../schema.ts'

import { luminance, perChannel } from '../colour.ts'
import { HIGHLIGHTS_ID, PARAMS, SHADOWS_ID } from '../schema.ts'

const ID = 'toneRegions'
/** The share of the pixel in the mask; the rest is the large blur, which keeps edges. */
const PIXEL_SHARE = 0.35
/** The gamma of the mask. */
const GAMMA = 2.2
/** Stops at the full slider, and the mask values where each region fades. */
const SHADOW_STOPS = 1.6
const SHADOW_END = 0.55
const HIGHLIGHT_STOPS = 0.9
const HIGHLIGHT_START = 0.45

/** The GLSL function of the same name. */
export function smoothstep(from: number, to: number, value: number): number {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
	return t * t * (3 - 2 * t)
}

/** A linear value as the mask sees it. */
const encode = (value: number) => Math.min(1, Math.max(0, value)) ** (1 / GAMMA)

/** Highlights and Shadows: gains in linear light, weighted by a mask of the pixel and its surroundings. */
export const toneRegions: Adjustment = {
	id: ID,
	group: 'light',
	domain: 'linear',
	inputs: ['rendered', 'raw'],
	params: PARAMS.filter((spec) => spec.id === HIGHLIGHTS_ID || spec.id === SHADOWS_ID),
	needs: ['blurLarge'],
	glsl: `
		float pixel = pow(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 1.0 / ${GAMMA});
		float blurred = pow(clamp(pow(x.blurLarge, ${GAMMA}) * exp2(exposure), 0.0, 1.0), 1.0 / ${GAMMA});
		float m = mix(blurred, pixel, ${PIXEL_SHARE});
		float dark = 1.0 - smoothstep(0.0, ${SHADOW_END}, m);
		float bright = smoothstep(${HIGHLIGHT_START}, 1.0, m);
		return c * exp2(shadows / 100.0 * ${SHADOW_STOPS} * dark + highlights / 100.0 * ${HIGHLIGHT_STOPS} * bright);`,
	reference(rgb, { exposure = 0, highlights = 0, shadows = 0 }, { aux: { blurLarge } }) {
		if (typeof blurLarge !== 'number') {
			throw new Error(`The stage ${ID} needs the map blurLarge.`)
		}
		const pixel = encode(luminance(rgb))
		const blurred = encode(blurLarge ** GAMMA * 2 ** exposure)
		const m = blurred + (pixel - blurred) * PIXEL_SHARE
		const dark = 1 - smoothstep(0, SHADOW_END, m)
		const bright = smoothstep(HIGHLIGHT_START, 1, m)
		const gain = 2 ** (shadows / 100 * SHADOW_STOPS * dark + highlights / 100 * HIGHLIGHT_STOPS * bright)
		return perChannel(rgb, (c) => c * gain)
	},
}
