// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, Values } from './schema.ts'
import type { ImageStats } from './stats.ts'

import { BLACK_REACH, WHITE_REACH } from './adjustments/end-points.ts'
import { TEMP_STRENGTH, TINT_STRENGTH } from './adjustments/white-balance.ts'
import {
	BLACKS_ID,
	clampValue,
	CONTRAST_ID,
	EXPOSURE_ID,
	HIGHLIGHTS_ID,
	INCREMENTAL_TEMPERATURE_ID,
	INCREMENTAL_TINT_ID,
	PARAMS,
	SATURATION_ID,
	SHADOWS_ID,
	VIBRANCE_ID,
	WHITES_ID,
} from './schema.ts'

/** The gamma of the predicted statistics, as the mockup predicts them. */
const DISPLAY_GAMMA = 2.2
/** A dark percentile is at least this much light, so that no logarithm sees zero. */
const LEAST_LIGHT = 1e-4

/** Where the median should sit, as a display value. */
const TARGET_MEDIAN = 0.46
/** How much of the way the median is moved: a dark picture may be meant dark. */
const EXPOSURE_SHARE = 0.6
/** How far above white, in linear light, the brightest half percent may go: the shoulder still holds it. */
const HEADROOM = 1.5
/** The most stops Auto moves either way. */
const EXPOSURE_LIMIT = 2
/** A smaller move is not worth an edit. */
const EXPOSURE_LEAST = 0.1

/** Above this the 90th percentile is pulled down, in proportion up to the strongest move at white. */
const HIGHLIGHT_FROM = 0.78
const HIGHLIGHT_MOST = 60
/** Below this the 10th percentile is lifted, in proportion up to the strongest move at black. */
const SHADOW_FROM = 0.22
const SHADOW_MOST = 50
/** Where the brightest and darkest half percent should end up. */
const WHITE_TARGET = 0.97
const BLACK_TARGET = 0.03
/** The end points move no further than this. */
const END_LIMIT = 40
/** The least value the Whites curve is solved at, so that nothing divides by nearly zero. */
const WHITE_SOLVED_FROM = 0.2
/** The spread between the quartiles that needs no contrast, and how strongly Auto answers a different one. */
const SPREAD_TARGET = 0.3
const SPREAD_STRENGTH = 50
const CONTRAST_LEAST = -10
const CONTRAST_MOST = 30
/** How much of the cast is corrected: part of it is the light the picture was taken for. */
const BALANCE_SHARE = 0.6
const BALANCE_LIMIT = 25
/** With fewer near-neutral pixels than this share there is nothing to read a cast from. */
const BALANCE_NEEDS = 0.02
/** Saturation from which a picture needs no Vibrance, and the strength for a duller one. */
const COLOURFUL = 0.35
const VIBRANCE_STRENGTH = 40
const VIBRANCE_MOST = 28

const SLIDER_FULL = 100

const PERCENTILES = { black: 0.005, shadow: 0.1, lower: 0.25, median: 0.5, upper: 0.75, highlight: 0.9, white: 0.995 }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const toLight = (display: number) => display ** DISPLAY_GAMMA
const toDisplay = (light: number) => light ** (1 / DISPLAY_GAMMA)

/** The display value of the first bin that reaches a share of the pixels. */
function percentile({ count, histogram }: ImageStats, share: number): number {
	let reached = 0
	const bin = histogram.findIndex((pixels) => {
		reached += pixels
		return reached >= count * share
	})
	return bin / (histogram.length - 1)
}

/** A value on the slider's step and within its range. */
function onSlider(id: string, value: number): number {
	const spec = PARAMS.find((param) => param.id === id)
	return spec === undefined ? value : clampValue(spec, value) ?? spec.neutral
}

/** Step 1: the median towards its target, as far as the brightest pixels allow. */
function exposureOf(stats: ImageStats): number {
	const light = (share: number) => Math.max(toLight(percentile(stats, share)), LEAST_LIGHT)
	const towards = EXPOSURE_SHARE * Math.log2(toLight(TARGET_MEDIAN) / light(PERCENTILES.median))
	const allowed = Math.log2(HEADROOM / light(PERCENTILES.white))
	const stops = onSlider(EXPOSURE_ID, clamp(Math.min(towards, allowed), -EXPOSURE_LIMIT, EXPOSURE_LIMIT))
	return Math.abs(stops) < EXPOSURE_LEAST ? 0 : stops
}

/** Steps 2 to 5: the tone sliders, from the percentiles as they are after Exposure. */
function toneOf(stats: ImageStats, stops: number): Values {
	const gain = 2 ** stops
	const after = (share: number) => toDisplay(Math.min(toLight(percentile(stats, share)) * gain, HEADROOM))
	const black = after(PERCENTILES.black)
	const white = Math.min(1, after(PERCENTILES.white))
	const spread = after(PERCENTILES.upper) - after(PERCENTILES.lower)
	const above = clamp((after(PERCENTILES.highlight) - HIGHLIGHT_FROM) / (1 - HIGHLIGHT_FROM), 0, 1)
	const below = clamp((SHADOW_FROM - after(PERCENTILES.shadow)) / SHADOW_FROM, 0, 1)
	// The end point stages solved for the move that puts the percentile on its target.
	const whites = (WHITE_TARGET - white) / (WHITE_REACH * Math.max(white, WHITE_SOLVED_FROM) ** 3)
	const blacks = (BLACK_TARGET - black) / (BLACK_REACH * (1 - black) ** 4)
	return {
		[HIGHLIGHTS_ID]: -above * HIGHLIGHT_MOST,
		[SHADOWS_ID]: below * SHADOW_MOST,
		[WHITES_ID]: clamp(whites * SLIDER_FULL, -END_LIMIT, END_LIMIT),
		[BLACKS_ID]: clamp(blacks * SLIDER_FULL, -END_LIMIT, END_LIMIT),
		[CONTRAST_ID]: clamp((SPREAD_TARGET - spread) / SPREAD_TARGET * SPREAD_STRENGTH, CONTRAST_LEAST, CONTRAST_MOST),
	}
}

/** Step 6: part of the increments that would make the near-neutral average grey. */
function balanceOf({ count, neutral }: ImageStats): Values {
	if (neutral.count / count < BALANCE_NEEDS) {
		return { [INCREMENTAL_TEMPERATURE_ID]: 0, [INCREMENTAL_TINT_ID]: 0 }
	}
	const { r, g, b } = neutral
	// The white balance stage's gains, solved for a grey average.
	const warm = -Math.log(r / b) / 2
	const magenta = Math.log(g / Math.sqrt(r * b)) / 1.5
	const part = (move: number) => clamp(move * BALANCE_SHARE * SLIDER_FULL, -BALANCE_LIMIT, BALANCE_LIMIT)
	return { [INCREMENTAL_TEMPERATURE_ID]: part(warm / TEMP_STRENGTH), [INCREMENTAL_TINT_ID]: part(magenta / TINT_STRENGTH) }
}

/** Steps 6 and 7; a black and white picture gets no colour moves. */
function colourOf(stats: ImageStats): Values {
	const vibrance = (COLOURFUL - stats.meanSaturation) / COLOURFUL * VIBRANCE_STRENGTH
	return { ...balanceOf(stats), [VIBRANCE_ID]: clamp(vibrance, 0, VIBRANCE_MOST) }
}

/** Whether the pixels differ in luminance at all; a single tone gives nothing to analyse. */
function hasRange({ histogram }: ImageStats): boolean {
	return histogram.filter((pixels) => pixels > 0).length > 1
}

const COLOUR_IDS = [INCREMENTAL_TEMPERATURE_ID, INCREMENTAL_TINT_ID, VIBRANCE_ID]
const TONE_IDS = [EXPOSURE_ID, CONTRAST_ID, HIGHLIGHTS_ID, SHADOWS_ID, WHITES_ID, BLACKS_ID]

/** The moves of every step, not yet on their sliders' steps. */
function movesOf(stats: ImageStats): Values {
	if (!hasRange(stats)) {
		return Object.fromEntries([...TONE_IDS, ...COLOUR_IDS].map((id) => [id, 0]))
	}
	const stops = exposureOf(stats)
	return { [EXPOSURE_ID]: stops, ...toneOf(stats, stops), ...colourOf(stats) }
}

/** The current edit with its Light and Colour sliders set from the statistics of the picture. */
export function auto(stats: ImageStats, current: EditSettings): EditSettings {
	const moves = Object.entries({ ...movesOf(stats), [SATURATION_ID]: 0 })
		.filter(([id]) => !(current.grayscale && COLOUR_IDS.includes(id)))
		.map(([id, value]) => [id, onSlider(id, value)] as const)
	return { ...current, values: { ...current.values, ...Object.fromEntries(moves) } }
}
