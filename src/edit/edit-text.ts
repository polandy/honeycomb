import type { CropHandle } from '../logic/edit/crop-keys.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParamSpec } from '../logic/edit/schema.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { DetailedToast } from '../shared/toast.ts'
import type { AspectId } from './crop-shape.ts'
import type { PanelTab } from './edit-rows.ts'

import { TEMPERATURE_ID } from '../logic/edit/schema.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { FREE, ORIGINAL, STRAIGHTEN } from './crop-shape.ts'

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
	[STRAIGHTEN.id]: () => t('honeycomb', 'Straighten'),
}

const TABS: Readonly<Record<PanelTab, () => string>> = {
	light: () => t('honeycomb', 'Light'),
	colour: () => t('honeycomb', 'Colour'),
	effects: () => t('honeycomb', 'Effects'),
	detail: () => t('honeycomb', 'Detail'),
	crop: () => t('honeycomb', 'Crop'),
}

const HANDLE_NAMES: Readonly<Record<CropHandle, () => string>> = {
	nw: () => t('honeycomb', 'Top left corner'),
	n: () => t('honeycomb', 'Top edge'),
	ne: () => t('honeycomb', 'Top right corner'),
	e: () => t('honeycomb', 'Right edge'),
	se: () => t('honeycomb', 'Bottom right corner'),
	s: () => t('honeycomb', 'Bottom edge'),
	sw: () => t('honeycomb', 'Bottom left corner'),
	w: () => t('honeycomb', 'Left edge'),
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
	const text = `${value < 0 ? MINUS : value > 0 && spec.signed ? '+' : ''}${digits}`
	return spec.id === STRAIGHTEN.id ? t('honeycomb', '{angle}°', { angle: text }) : text
}

/** The width of a parameter's longest value in digits, one more for a sign wider than a digit, so its column never changes. */
export function valueWidth(spec: ParamSpec): number {
	return Math.max(valueText(spec, spec.min).length, valueText(spec, spec.max).length) + 1
}

/** The name of a handle of the crop frame. */
export function handleText(handle: CropHandle): string {
	return HANDLE_NAMES[handle]()
}

/** The word of an aspect chip. */
export function aspectText(id: AspectId): string {
	return id === FREE ? t('honeycomb', 'Free') : id === ORIGINAL ? t('honeycomb', 'Original') : id
}

/** What an aspect chip does. */
export function aspectTip(id: AspectId): string {
	return id === FREE
		? t('honeycomb', 'Crop to any shape')
		: id === ORIGINAL ? t('honeycomb', 'Crop in the shape of the photo') : t('honeycomb', 'Crop to {aspect}', { aspect: id })
}

/** The crop tools as a whole. */
export function cropToolText(): string {
	return t('honeycomb', 'Crop and straighten')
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

/** Which sidecars an undo left with the edit and why: the only one in the message, several in the details (EDIT-004.22). */
export function notTakenBack(failed: readonly SidecarFailure[]): DetailedToast {
	const named = failed.map(({ path, reason }) => ({ file: path.slice(path.lastIndexOf('/') + 1), reason: sidecarFailureReason(reason) }))
	const [only] = named
	if (only !== undefined && named.length === 1) {
		return { message: t('honeycomb', 'Could not undo the edit in {file}. {reason}', only, undefined, PLAIN_TEXT), details: [] }
	}
	return {
		message: n('honeycomb', 'Could not undo the edit in {count} sidecar', 'Could not undo the edit in {count} sidecars', named.length, { count: formatNumber(named.length) }, PLAIN_TEXT),
		details: named.map((each) => t('honeycomb', '{file}: {reason}', each, undefined, PLAIN_TEXT)),
	}
}

/** What an open edit says of a failed save; only a device without a connection is told so, a server that refuses is not. */
export function openEditNotSavedText(failed: readonly SidecarFailure[], isOnline = navigator.onLine): string {
	return !isOnline && failed.some(({ reason }) => reason === UNREACHABLE) ? offlineText() : notSavedText(failed)
}
