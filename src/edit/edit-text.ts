// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParamSpec } from '../logic/edit/schema.ts'
import type { PanelTab } from './edit-rows.ts'

import { TEMPERATURE_ID } from '../logic/edit/schema.ts'
import { t } from '../shared/l10n.ts'

/** The minus sign of typography, as wide as the plus. */
const MINUS = '−'

/** The words of the parameters and of the planned rows, by id. */
const LABELS: Readonly<Record<string, () => string>> = {
	exposure: () => t('honeycomb', 'Exposure'),
	contrast: () => t('honeycomb', 'Contrast'),
	highlights: () => t('honeycomb', 'Highlights'),
	shadows: () => t('honeycomb', 'Shadows'),
	whites: () => t('honeycomb', 'Whites'),
	blacks: () => t('honeycomb', 'Blacks'),
	incrementalTemperature: () => t('honeycomb', 'Temp'),
	incrementalTint: () => t('honeycomb', 'Tint'),
	temperature: () => t('honeycomb', 'Temp'),
	tint: () => t('honeycomb', 'Tint'),
	profile: () => t('honeycomb', 'Profile'),
	vibrance: () => t('honeycomb', 'Vibrance'),
	saturation: () => t('honeycomb', 'Saturation'),
	texture: () => t('honeycomb', 'Texture'),
	clarity: () => t('honeycomb', 'Clarity'),
	dehaze: () => t('honeycomb', 'Dehaze'),
	vignette: () => t('honeycomb', 'Vignette'),
	vignetteMidpoint: () => t('honeycomb', 'Midpoint'),
	vignetteFeather: () => t('honeycomb', 'Feather'),
	sharpening: () => t('honeycomb', 'Sharpening'),
	noiseReduction: () => t('honeycomb', 'Noise reduction'),
	toneCurve: () => t('honeycomb', 'Tone curve'),
	whiteBalancePicker: () => t('honeycomb', 'White balance picker'),
	colourMix: () => t('honeycomb', 'Colour mix'),
	colourGrading: () => t('honeycomb', 'Colour grading'),
	grain: () => t('honeycomb', 'Grain'),
}

const TABS: Readonly<Record<PanelTab, () => string>> = {
	light: () => t('honeycomb', 'Light'),
	colour: () => t('honeycomb', 'Colour'),
	effects: () => t('honeycomb', 'Effects'),
	detail: () => t('honeycomb', 'Detail'),
	crop: () => t('honeycomb', 'Crop'),
}

/** The word of a parameter; one without a translation keeps the registry's. */
export function paramLabel(spec: ParamSpec): string {
	return LABELS[spec.id]?.() ?? spec.label
}

/** The word of a planned row. */
export function laterLabel(id: string): string {
	return LABELS[id]?.() ?? id
}

/** The word of a group or of the crop tools. */
export function tabLabel(tab: PanelTab): string {
	return TABS[tab]()
}

/** A value as the panel shows and speaks it: "+0.65", "−12", "0", "5500 K". */
export function valueText(spec: ParamSpec, value: number): string {
	const digits = value === 0 ? '0' : Math.abs(value).toFixed(spec.digits)
	if (spec.id === TEMPERATURE_ID) {
		return t('honeycomb', '{value} K', { value: digits })
	}
	return `${value < 0 ? MINUS : value > 0 && spec.signed ? '+' : ''}${digits}`
}

/** The width of a parameter's longest value in digits, one more for a sign wider than a digit, so its column never changes. */
export function valueWidth(spec: ParamSpec): number {
	return Math.max(valueText(spec, spec.min).length, valueText(spec, spec.max).length) + 1
}

/** The names of the profiles, each at its value. */
export function profileNames(): readonly string[] {
	return [t('honeycomb', 'Standard'), t('honeycomb', 'Neutral'), t('honeycomb', 'Vivid')]
}

/** The names of the White balance list; Custom only while it is the state. */
export function whiteBalanceNames(asShot: boolean): readonly string[] {
	const names = [t('honeycomb', 'As Shot')]
	return asShot ? names : [...names, t('honeycomb', 'Custom')]
}

/** What a slider's tooltip says. */
export function sliderTip(label: string): string {
	return t('honeycomb', '{setting}: double-click to reset', { setting: label })
}

/** Why no control of the panel can run now. */
export function savingText(): string {
	return t('honeycomb', 'Saving…')
}
