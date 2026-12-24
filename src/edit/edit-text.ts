// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParamSpec } from '../logic/edit/schema.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { PanelTab } from './edit-rows.ts'

import { TEMPERATURE_ID } from '../logic/edit/schema.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'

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

/** The action that sets every setting to neutral. */
export function resetText(): string {
	return t('honeycomb', 'Reset edit')
}

/** The action that lists the lines a save would write, and its dialog. */
export function whatIsSavedText(): string {
	return t('honeycomb', 'What is saved')
}

/** Why no control of the panel can run before the photo is there. */
export function loadingText(): string {
	return t('honeycomb', 'Loading the photo…')
}

/** What shows in place of an edit that cannot run in this browser (EDIT-002.12). */
export function unavailableText(): string {
	return t('honeycomb', 'Editing is not available in this browser.')
}

/** What the loupe says once when this browser cannot draw the edits of photos (EDIT-007.11). */
export function notShownText(): string {
	return t('honeycomb', 'Edits cannot be shown on this device.')
}

/** What shows when the photo to edit did not load. */
export function photoNotLoadedText(): string {
	return t('honeycomb', 'This photo could not be loaded.')
}

/** What a save that did not reach the server says while the edit stays open (EDIT-004.12). */
function offlineText(): string {
	return t('honeycomb', 'No connection. Your changes are still here.')
}

/** Why a save failed; it names the file when only one sidecar of a pair did (EDIT-004.12). */
export function notSavedText(failed: readonly SidecarFailure[]): string {
	const [first] = failed
	if (first === undefined) {
		return t('honeycomb', 'Could not save the edit')
	}
	const { picture: { raw, rendered }, path, reason } = first
	const message = raw !== null && rendered !== null && failed.length === 1
		? t('honeycomb', 'Could not save the edit to {file}', { file: path.slice(path.lastIndexOf('/') + 1) }, undefined, PLAIN_TEXT)
		: t('honeycomb', 'Could not save the edit')
	return t('honeycomb', '{message}. {reason}', { message, reason: sidecarFailureReason(reason) }, undefined, PLAIN_TEXT)
}

/** What an open edit says of a failed save; only a device without a connection is told so, a server that refuses is not. */
export function openEditNotSavedText(failed: readonly SidecarFailure[], isOnline = navigator.onLine): string {
	return !isOnline && failed.some(({ reason }) => reason === UNREACHABLE) ? offlineText() : notSavedText(failed)
}
