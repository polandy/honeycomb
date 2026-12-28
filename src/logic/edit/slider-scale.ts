// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParamSpec } from './schema.ts'

import { clampValue, TEMPERATURE_ID } from './schema.ts'

/** A value and the place of the thumb for it, from 0 at the start of the track to 1 at its end. */
type Stop = readonly [value: number, position: number]

/** Where a slider's values sit on its track. */
interface SliderScale {
	/** The steps from one end of the range to the other. */
	readonly steps: number
	/** The place of a value on the track, from 0 to 1. */
	toPosition(value: number): number
	/** The value at a place, on a step and within the range. */
	toValue(position: number): number
}

/** The tracks that are not linear: the range below 10000 K gets three quarters of it. */
const TABLES: Readonly<Record<string, readonly Stop[]>> = {
	[TEMPERATURE_ID]: [
		[2000, 0],
		[4000, 0.25],
		[6500, 0.5],
		[10000, 0.75],
		[50000, 1],
	],
}

/** Maps `x` along straight lines between the points; beyond an end it stays at that end. */
function interpolate(points: readonly (readonly [x: number, y: number])[], x: number): number {
	const above = points.findIndex(([end]) => end >= x)
	const next = above < 0 ? points.length - 1 : Math.max(1, above)
	const [[x0, y0], [x1, y1]] = [points[next - 1]!, points[next]!]
	const share = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))
	return y0 + share * (y1 - y0)
}

/** The scale of a parameter: its table, or linear. */
export function scaleOf(spec: ParamSpec): SliderScale {
	const stops: readonly Stop[] = TABLES[spec.id] ?? [[spec.min, 0], [spec.max, 1]]
	const places = stops.map(([value, position]) => [position, value] as const)
	return {
		steps: Math.round((spec.max - spec.min) / spec.step),
		toPosition: (value) => interpolate(stops, value),
		toValue: (position) => clampValue(spec, interpolate(places, position)) ?? spec.neutral,
	}
}
