// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, InputKind, SourceFacts } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { PanelTab } from './edit-rows.ts'
import type { PasteResult, SkipReason } from './paste-edit.ts'
import type { TakenBack } from './take-back.ts'

import { CROP_ID, GRAYSCALE_ID, settingsOf, STRAIGHTEN_ID } from '../logic/edit/copy-selection.ts'
import { INCREMENTAL_TEMPERATURE_ID, INCREMENTAL_TINT_ID, neutral, PARAMS, PROFILE_ID, TEMPERATURE_ID } from '../logic/edit/schema.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { STRAIGHTEN } from './crop-shape.ts'
import { CROP_TAB, GROUPS } from './edit-rows.ts'
import { paramLabel, profileNames, tabLabel, valueText } from './edit-text.ts'
import { CHANGED } from './take-back.ts'
import { FLIP_ID, ROTATE_ID, turnParts } from './turn-parts.ts'

const WHITE_BALANCE_ID = 'whiteBalance'
const QUARTER_DEGREES = 90
const whiteBalanceText = () => t('honeycomb', 'White balance')

/** The groups that are no tab of the panel. */
const GROUP_TEXT: Readonly<Record<string, () => string>> = {
	geometry: () => t('honeycomb', 'Geometry'),
	profile: () => t('honeycomb', 'Profile'),
}

/** The settings that are not one parameter of the panel. */
const SETTING_TEXT: Readonly<Record<string, () => string>> = {
	[CROP_ID]: () => t('honeycomb', 'Crop frame'),
	[STRAIGHTEN_ID]: () => t('honeycomb', 'Straighten'),
	[GRAYSCALE_ID]: () => t('honeycomb', 'Black and white'),
	[WHITE_BALANCE_ID]: whiteBalanceText,
	[ROTATE_ID]: () => t('honeycomb', 'Rotate'),
	[FLIP_ID]: () => t('honeycomb', 'Flip'),
}

/** The photo whose settings the dialog shows; `size` is that of the oriented photo. */
interface ShownPhoto {
	readonly settings: EditSettings
	readonly source: SourceFacts
	readonly size: Size | null
	readonly orientation: number
}

const specOf = (id: string) => PARAMS.find((spec) => spec.id === id)!
const onOff = (on: boolean) => (on ? t('honeycomb', 'On') : t('honeycomb', 'Off'))

/** The name of a group row. */
export function groupLabel(id: string): string {
	const tabs: readonly PanelTab[] = [...GROUPS, CROP_TAB]
	const tab = tabs.find((each) => each === id)
	return tab === undefined ? GROUP_TEXT[id]!() : tabLabel(tab)
}

/** The name of one setting. */
export function settingLabel(id: string): string {
	return SETTING_TEXT[id]?.() ?? paramLabel(specOf(id))
}

/** The value of one setting on the photo. */
export function settingValue(id: string, { settings, source, size, orientation }: ShownPhoto): string {
	const { crop } = settings
	const valueOf = (param: string) => settings.values[param] ?? neutral(source).values[param]!
	switch (id) {
		case CROP_ID:
			return crop === null ? t('honeycomb', 'Whole photo') : size === null ? onOff(true) : t('honeycomb', '{width} × {height}', { width: formatNumber(Math.round(crop.w)), height: formatNumber(Math.round(crop.h)) })
		case STRAIGHTEN_ID:
			return valueText(STRAIGHTEN, crop?.angle ?? 0)
		case GRAYSCALE_ID:
			return onOff(settings.grayscale)
		case ROTATE_ID:
			return t('honeycomb', '{angle}°', { angle: String(turnParts(orientation).quarters * QUARTER_DEGREES) })
		case FLIP_ID:
			return onOff(turnParts(orientation).mirrored)
		case WHITE_BALANCE_ID:
			return valueText(specOf(TEMPERATURE_ID), valueOf(TEMPERATURE_ID))
		case PROFILE_ID:
			return profileNames()[valueOf(PROFILE_ID)] ?? ''
		default:
			return valueText(specOf(id), valueOf(id))
	}
}

/** The dialog and the action that opens it. */
export const copySettingsText = () => t('honeycomb', 'Copy settings')
export const pasteSettingsText = () => t('honeycomb', 'Paste settings')
export const copyToNextText = () => t('honeycomb', 'Copy to next')

/** The line below the dialog's title. */
export function leadText(name: string): string {
	return t('honeycomb', 'From {name}. Paste and Copy to next apply only what is checked.', { name }, undefined, PLAIN_TEXT)
}

/** The line below a group's title: "1 of 6 checked". */
export function checkedText(checked: number, total: number): string {
	return t('honeycomb', '{checked} of {total} checked', { checked: formatNumber(checked), total: formatNumber(total) })
}

/** Why nothing is copied (EDIT-006.6). */
export const nothingCheckedText = () => t('honeycomb', 'Check at least one setting to copy')

/** What the confirm button does. */
export function confirmText(count: number): string {
	return n('honeycomb', 'Copy {count} setting', 'Copy {count} settings', count, { count: formatNumber(count) })
}

/** The toast of a copy (EDIT-006.5). */
export function copiedText(count: number, name: string): string {
	return n('honeycomb', 'Copied {count} setting from {name}', 'Copied {count} settings from {name}', count, { count: formatNumber(count), name }, PLAIN_TEXT)
}

/** Why a paste or *Copy to next* cannot run. */
export const nothingCopiedText = () => t('honeycomb', 'Copy settings first')
export const lastPhotoText = () => t('honeycomb', 'This is the last photo')
export const nextNotEditableText = () => t('honeycomb', 'The next photo cannot be edited')
export const pasteRunningText = () => t('honeycomb', '{job} is running', { job: pasteSettingsText() }, undefined, PLAIN_TEXT)
export const nothingSelectedText = () => t('honeycomb', 'Select photos first')
export const noneEditableText = () => t('honeycomb', 'None of the selected photos can be edited')

/** Which settings a target of another kind of picture keeps (EDIT-012.3); null for none. */
function stayedText(stayed: readonly string[]): string | null {
	const whiteBalance = stayed.some((id) => id === WHITE_BALANCE_ID || id === INCREMENTAL_TEMPERATURE_ID || id === INCREMENTAL_TINT_ID)
	const profile = stayed.includes(PROFILE_ID)
	if (whiteBalance && profile) {
		return t('honeycomb', 'White balance and profile stay as they are.')
	}
	return whiteBalance ? t('honeycomb', 'White balance stays as it is.') : profile ? t('honeycomb', 'Profile stays as it is.') : null
}

/** The toast of a paste onto a photo of the kind: "Pasted 14 settings" (EDIT-006.8). */
export function pastedText({ settings: { checked } }: EditClip, kind: InputKind): string {
	const taken = new Set(settingsOf(kind).map(({ id }) => id))
	const stayed = checked.filter((id) => !taken.has(id))
	const count = checked.length - stayed.length
	const pasted = n('honeycomb', 'Pasted {count} setting', 'Pasted {count} settings', count, { count: formatNumber(count) })
	const note = stayedText(stayed)
	return note === null ? pasted : t('honeycomb', '{pasted}. {note}', { pasted, note })
}

/** Why a sidecar did not take the paste; a device without a connection is told so. */
export function pasteFailureReason({ reason }: SidecarFailure, isOnline = navigator.onLine): string {
	return !isOnline && reason === UNREACHABLE ? t('honeycomb', 'No connection') : sidecarFailureReason(reason)
}

/** The error toast of a paste onto one photo. */
export function notPastedText(failed: readonly SidecarFailure[]): string {
	const message = t('honeycomb', 'Could not paste the settings')
	const [first] = failed
	return first === undefined ? message : t('honeycomb', '{message}. {reason}', { message, reason: pasteFailureReason(first) }, undefined, PLAIN_TEXT)
}

/** The photos that failed, once each: a pair has two sidecars. */
export function failedPictures({ failed }: Pick<PasteResult, 'failed'>): readonly SidecarFailure['picture'][] {
	return [...new Set(failed.map(({ picture }) => picture))]
}

/** The first count with how many were skipped and failed beside it. */
export function withLeftText(first: string, skipped: number, failed: number): string {
	return [
		first,
		...(skipped === 0 ? [] : [t('honeycomb', '{count} skipped', { count: formatNumber(skipped) })]),
		...(failed === 0 ? [] : [t('honeycomb', '{count} failed', { count: formatNumber(failed) })]),
	].join(', ')
}

/** What a paste job did: "2 written, 1 skipped". */
export function outcomeText(result: PasteResult): string {
	return withLeftText(t('honeycomb', '{count} written', { count: formatNumber(result.written.length) }), result.skipped.length, failedPictures(result).length)
}

/** What the undo of a paste job did: "2 taken back, 1 skipped". */
export function takenBackText(answer: TakenBack): string {
	return withLeftText(t('honeycomb', '{count} taken back', { count: formatNumber(answer.taken.length) }), answer.skipped.length, failedPictures(answer).length)
}

const SKIP_TEXT: Readonly<Record<SkipReason | typeof CHANGED, () => string>> = {
	readOnly: () => t('honeycomb', 'read only'),
	video: () => t('honeycomb', 'a video'),
	noSidecar: () => t('honeycomb', 'in Immich'),
	[CHANGED]: () => t('honeycomb', 'edited since'),
}

type Named = { readonly picture: { readonly baseName: string } }

/** The skipped photos by name with their reasons, empty without one. */
export function skippedText(skipped: PasteResult['skipped'] | TakenBack['skipped']): string {
	const names = skipped.map(({ picture, reason }) => t('honeycomb', '{name} ({reason})', { name: picture.baseName, reason: SKIP_TEXT[reason]() }, undefined, PLAIN_TEXT)).join(', ')
	return names === '' ? '' : t('honeycomb', 'Skipped: {names}.', { names }, undefined, PLAIN_TEXT)
}

/** The done photos by name, in the sentence of `say`, and the skipped ones with their reasons. */
function namedText(done: readonly Named[], skipped: PasteResult['skipped'] | TakenBack['skipped'], say: (names: string) => string): string {
	const names = done.map(({ picture }) => picture.baseName).join(', ')
	const left = skippedText(skipped)
	return [
		...(names === '' ? [] : [say(names)]),
		...(left === '' ? [] : [left]),
	].join(' ')
}

/** The written and the skipped photos by name, for the job's end report. */
export function reportText({ written, skipped }: PasteResult): string {
	return namedText(written, skipped, (names) => t('honeycomb', 'Written: {names}.', { names }, undefined, PLAIN_TEXT))
}

/** The same report of the job's undo. */
export function undoReportText({ taken, skipped }: TakenBack): string {
	return namedText(taken, skipped, (names) => t('honeycomb', 'Taken back: {names}.', { names }, undefined, PLAIN_TEXT))
}

/** What the undo of a paste job left: edits made since, and photos it can go on with. */
export function undoNoteText({ skipped, left }: TakenBack): string {
	return [
		...(skipped.length === 0 ? [] : [t('honeycomb', 'Photos edited after the paste keep that edit.')]),
		...(left.length === 0 ? [] : [t('honeycomb', 'Undo goes on with the photos that still have the paste.')]),
	].join(' ')
}

/** A photo that failed, by name, with the reason. */
export function failureText(failure: SidecarFailure): string {
	return t('honeycomb', '{name}: {reason}', { name: failure.picture.baseName, reason: pasteFailureReason(failure) }, undefined, PLAIN_TEXT)
}

/** "2 of 5 photos", how far a paste is. */
export function doneText(done: number, total: number): string {
	return n('honeycomb', '{done} of {count} photo', '{done} of {count} photos', total, { done: formatNumber(done), count: formatNumber(total) })
}
