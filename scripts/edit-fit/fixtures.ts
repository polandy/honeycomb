// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The edits the look is measured on, generated from the registry (docs/dev/edit-look.md).
import type { Registry } from '../../src/logic/edit/registry.ts'
import type { EditSettings, InputKind, ParamSpec, Values } from '../../src/logic/edit/schema.ts'

import { grayscale as blackAndWhite } from '../../src/logic/edit/adjustments/grayscale.ts'
import {
	BLACKS_ID,
	clampValue,
	CLARITY_ID,
	CONTRAST_ID,
	DEHAZE_ID,
	EXPOSURE_ID,
	HIGHLIGHTS_ID,
	INCREMENTAL_TEMPERATURE_ID,
	INCREMENTAL_TINT_ID,
	neutralValue,
	SATURATION_ID,
	SHADOWS_ID,
	SHARPENING_ID,
	TEXTURE_ID,
	VIBRANCE_ID,
	VIGNETTE_ID,
	WHITES_ID,
} from '../../src/logic/edit/schema.ts'

/** The sample pictures; each fixture uses one. */
export const SAMPLES = ['dark', 'haze', 'indoor', 'colour'] as const

/** The name of a sample picture. */
export type SampleName = typeof SAMPLES[number]

/** One edit of one sample picture. */
export interface Fixture {
	readonly id: string
	readonly kind: InputKind
	readonly sample: SampleName
	/** Only the values the fixture moves; the others are neutral. */
	readonly settings: EditSettings
}

const LOOK_PREFIX = 'look-'
const DEFAULT_SAMPLE: SampleName = 'indoor'

/** The sample that shows a setting best; fixed per setting, so a new adjustment moves no other reference. */
const SAMPLE_OF: Readonly<Record<string, SampleName>> = {
	[EXPOSURE_ID]: 'colour',
	[SHADOWS_ID]: 'dark',
	[BLACKS_ID]: 'dark',
	[INCREMENTAL_TEMPERATURE_ID]: 'dark',
	[INCREMENTAL_TINT_ID]: 'dark',
	[VIBRANCE_ID]: 'colour',
	[SATURATION_ID]: 'colour',
	[DEHAZE_ID]: 'haze',
	[VIGNETTE_ID]: 'haze',
	[blackAndWhite.id]: 'colour',
}

/** How far a medium value is from neutral where half the way to the end is an extreme edit. */
const MEDIUM_STEP: Readonly<Record<string, number>> = { [EXPOSURE_ID]: 1 }

interface Look {
	readonly name: string
	readonly sample: SampleName
	readonly grayscale?: true
	readonly values: Values
}

/** Edits that move several settings, as a person would combine them. */
const LOOKS: readonly Look[] = [
	{ name: 'bright', sample: 'indoor', values: { [EXPOSURE_ID]: 0.6, [SHADOWS_ID]: 40, [WHITES_ID]: 15, [VIBRANCE_ID]: 20 } },
	{ name: 'recover', sample: 'dark', values: { [EXPOSURE_ID]: 0.5, [CONTRAST_ID]: 15, [HIGHLIGHTS_ID]: -60, [SHADOWS_ID]: 50 } },
	{ name: 'warm', sample: 'colour', values: { [INCREMENTAL_TEMPERATURE_ID]: 25, [INCREMENTAL_TINT_ID]: 5, [CONTRAST_ID]: 10, [VIBRANCE_ID]: 25, [VIGNETTE_ID]: -20 } },
	{ name: 'matte', sample: 'dark', values: { [INCREMENTAL_TEMPERATURE_ID]: -20, [CONTRAST_ID]: -20, [BLACKS_ID]: 30, [SATURATION_ID]: -25 } },
	{ name: 'crisp', sample: 'haze', values: { [CLARITY_ID]: 30, [TEXTURE_ID]: 25, [DEHAZE_ID]: 20, [SHARPENING_ID]: 60 } },
	{ name: 'mono', sample: 'colour', grayscale: true, values: { [CONTRAST_ID]: 30, [HIGHLIGHTS_ID]: -20, [CLARITY_ID]: 20, [VIGNETTE_ID]: -30 } },
]

type Side = 'low' | 'high'

/** The medium value on one side of neutral, or null where the setting ends there. */
function mediumValue(spec: ParamSpec, kind: InputKind, side: Side): number | null {
	const rest = neutralValue(spec, { kind })
	const end = side === 'low' ? spec.min : spec.max
	const step = Math.sign(end - rest) * (MEDIUM_STEP[spec.id] ?? Math.abs(end - rest) / 2)
	const value = clampValue(spec, rest + step)
	return value === undefined || value === rest ? null : value
}

/** The setting moved to one side as values; none where it ends there. */
function moved(spec: ParamSpec, kind: InputKind, side: Side): Values {
	const value = mediumValue(spec, kind, side)
	return value === null ? {} : { [spec.id]: value }
}

/** Whether a fixture is one of the combined looks. */
export function isLook({ id }: Fixture): boolean {
	return id.startsWith(LOOK_PREFIX)
}

/** Every fixture of an input kind: each setting alone on both sides, black and white, shaped sub-sliders and the combined looks. */
export function fixturesOf(registry: Registry, kind: InputKind): readonly Fixture[] {
	const params = registry.params(kind)
	const hasGrayscale = registry.ordered(kind).some(({ id }) => id === blackAndWhite.id)
	const fixture = (id: string, sample: SampleName | undefined, values: Values, grayscale = false): Fixture => (
		{ id, kind, sample: sample ?? DEFAULT_SAMPLE, settings: { values, grayscale, crop: null } }
	)

	const singles = params.flatMap((spec) => {
		const parent = params.find(({ id }) => id === spec.parent)
		// A sub-slider changes nothing while its parent rests.
		const base = parent === undefined ? {} : moved(parent, kind, 'low')
		return (['low', 'high'] as const).flatMap((side) => {
			const values = moved(spec, kind, side)
			return Object.keys(values).length === 0 ? [] : [fixture(`${spec.id}-${side}`, SAMPLE_OF[parent?.id ?? spec.id], { ...base, ...values })]
		})
	})
	const shaped = params.flatMap((spec) => {
		const children = params.filter(({ parent }) => parent === spec.id)
		const values = Object.assign({}, ...[spec, ...children].map((each) => moved(each, kind, 'low')))
		return children.length === 0 ? [] : [fixture(`${spec.id}-shaped`, SAMPLE_OF[spec.id], values)]
	})
	const known = new Set(params.map(({ id }) => id))
	const looks = LOOKS.flatMap(({ name, sample, values, grayscale = false }) => {
		const registered = Object.fromEntries(Object.entries(values).filter(([id]) => known.has(id)))
		return Object.keys(registered).length === 0 ? [] : [fixture(`${LOOK_PREFIX}${name}`, sample, registered, grayscale && hasGrayscale)]
	})
	return [
		...singles,
		...(hasGrayscale ? [fixture(blackAndWhite.id, SAMPLE_OF[blackAndWhite.id], {}, true)] : []),
		...shaped,
		...looks,
	]
}
