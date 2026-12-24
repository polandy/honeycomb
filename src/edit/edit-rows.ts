// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Registry } from '../logic/edit/registry.ts'
import type { EditSettings, GroupId, InputKind, ParamSpec, SourceFacts } from '../logic/edit/schema.ts'

import { GRAYSCALE_ID } from '../logic/edit/copy-selection.ts'
import { neutralValue, NOISE_REDUCTION_ID, PARAMS, PROFILE_ID, TEMPERATURE_ID, TINT_ID } from '../logic/edit/schema.ts'

/** The groups in the order the panel and the tabs show them. */
export const GROUPS: readonly GroupId[] = ['light', 'colour', 'effects', 'detail']

/** The tab of the crop tools, beside the groups. */
export const CROP_TAB = 'crop'

/** What the panel shows: a group, or the crop tools. */
export type PanelTab = GroupId | typeof CROP_TAB

/** One row of a group. */
type EditRow
	= | { readonly type: 'slider', readonly spec: ParamSpec }
		| { readonly type: 'profileList', readonly spec: ParamSpec }
		| { readonly type: 'whiteBalanceList' }
		| { readonly type: 'grayscaleSwitch' }
		| { readonly type: 'planned', readonly id: string }

/** The events every part of the panel passes up. */
export const CHANGE = 'change'
export const GESTURE_START = 'gestureStart'
export const GESTURE_END = 'gestureEnd'

/** The planned settings per group; one leaves the list once the registry has a parameter of its id. */
const LATER: Readonly<Record<GroupId, readonly string[]>> = {
	light: ['toneCurve'],
	colour: ['whiteBalancePicker', 'colourMix', 'colourGrading'],
	effects: ['grain'],
	detail: [NOISE_REDUCTION_ID],
}

/** The place of a parameter in EDIT-004's table; one it does not know comes last. */
function rank(spec: ParamSpec): number {
	const index = PARAMS.indexOf(spec)
	return index < 0 ? PARAMS.length : index
}

/** The parameters a group has for an input kind, in the order of the table. */
function paramsIn(group: GroupId, kind: InputKind, registry: Registry): readonly ParamSpec[] {
	const ofKind = new Set(registry.params(kind))
	return registry.byGroup(group, kind)
		.flatMap((adjustment) => adjustment.params)
		.filter((spec) => ofKind.has(spec))
		.sort((a, b) => rank(a) - rank(b))
}

/** The value of a parameter in an edit; a missing one is neutral. */
export function valueOf(spec: ParamSpec, settings: EditSettings, source: SourceFacts): number {
	return settings.values[spec.id] ?? neutralValue(spec, source)
}

/** Whether a parameter is away from its neutral value. */
function isSet(spec: ParamSpec, settings: EditSettings, source: SourceFacts): boolean {
	return valueOf(spec, settings, source) !== neutralValue(spec, source)
}

/** The parameters that show: a sub-slider only while its parent is not neutral. */
function shownParams(group: GroupId, settings: EditSettings, source: SourceFacts, registry: Registry): readonly ParamSpec[] {
	const specs = paramsIn(group, source.kind, registry)
	return specs.filter((spec) => {
		const parent = specs.find((other) => other.id === spec.parent)
		return parent === undefined || isSet(parent, settings, source)
	})
}

/** Whether the group has the Black and white switch. */
function hasGrayscale(group: GroupId, kind: InputKind, registry: Registry): boolean {
	return registry.byGroup(group, kind).some((adjustment) => adjustment.id === GRAYSCALE_ID)
}

/** The rows of one parameter: the White balance list stands above Temp in Kelvin. */
function rowsOfParam(spec: ParamSpec): readonly EditRow[] {
	if (spec.id === PROFILE_ID) {
		return [{ type: 'profileList', spec }]
	}
	const slider: EditRow = { type: 'slider', spec }
	return spec.id === TEMPERATURE_ID ? [{ type: 'whiteBalanceList' }, slider] : [slider]
}

/** The rows of a group: its settings, Black and white, then what comes later. */
export function rowsOf(group: GroupId, settings: EditSettings, source: SourceFacts, registry: Registry): readonly EditRow[] {
	const known = new Set(registry.params(source.kind).map((spec) => spec.id))
	const grayscale: readonly EditRow[] = hasGrayscale(group, source.kind, registry) ? [{ type: 'grayscaleSwitch' }] : []
	const later = LATER[group].filter((id) => !known.has(id)).map((id): EditRow => ({ type: 'planned', id }))
	return [...shownParams(group, settings, source, registry).flatMap(rowsOfParam), ...grayscale, ...later]
}

/** Whether a setting that the group or the crop tab shows is away from neutral. */
export function isChanged(tab: PanelTab, settings: EditSettings, source: SourceFacts, registry: Registry): boolean {
	if (tab === CROP_TAB) {
		return settings.crop !== null
	}
	return shownParams(tab, settings, source, registry).some((spec) => isSet(spec, settings, source))
		|| (settings.grayscale && hasGrayscale(tab, source.kind, registry))
}

/** The parameters of an absolute white balance, Temp and Tint, where the kind has them. */
export function whiteBalanceParams(kind: InputKind, registry: Registry): readonly ParamSpec[] {
	return registry.params(kind).filter((spec) => spec.id === TEMPERATURE_ID || spec.id === TINT_ID)
}

/** Whether the white balance is the one the camera stored. */
export function isAsShot(settings: EditSettings, source: SourceFacts, registry: Registry): boolean {
	return !whiteBalanceParams(source.kind, registry).some((spec) => isSet(spec, settings, source))
}
