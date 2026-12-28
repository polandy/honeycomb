// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, InputKind, ParamSpec, SourceFacts } from './schema.ts'

import { neutral, PARAMS } from './schema.ts'

/** One checkbox of the Copy settings dialog and the parameters it carries. */
interface CopySetting {
	readonly id: string
	readonly label: string
	/** Empty for what is not a number: the crop, black and white and the orientation. */
	readonly params: readonly string[]
	readonly checkedByDefault: boolean
}

/** One group row of the dialog. */
export interface CopyGroup {
	readonly id: string
	readonly label: string
	readonly settings: readonly CopySetting[]
}

/** The checked settings by id; it may hold settings only the other input kind has. */
type Selection = ReadonlySet<string>

type PresetName = 'all' | 'modified' | 'none'

/** The ids of the settings that are not parameters. */
export const CROP_ID = 'crop'
export const STRAIGHTEN_ID = 'straighten'
export const GRAYSCALE_ID = 'grayscale'

type GroupState = 'all' | 'some' | 'none'

// Spelled as keys: the values are words other modules use for other things.
const STATES: Readonly<Record<GroupState, number>> = { none: 0, some: 1, all: 2 }

// Ids are keys, so each is spelled only where the parameter table declares it.
/** The rows in the dialog's order; a setting without a label takes the one of its parameter. */
const LAYOUT: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {
	crop: { crop: 'Crop frame', straighten: 'Straighten' },
	light: { exposure: null, contrast: null, highlights: null, shadows: null, whites: null, blacks: null },
	colour: { incrementalTemperature: null, incrementalTint: null, whiteBalance: 'White balance', vibrance: null, saturation: null, grayscale: 'Black and white' },
	effects: { texture: null, clarity: null, dehaze: null, vignette: null },
	detail: { sharpening: null, noiseReduction: null },
	geometry: { rotate: 'Rotate', flip: 'Flip' },
	profile: { profile: null },
}

/** A group without a label here takes its first setting's. */
const GROUP_LABELS: Readonly<Record<string, string>> = { crop: 'Crop', light: 'Light', colour: 'Colour', effects: 'Effects', detail: 'Detail', geometry: 'Geometry' }

/** Groups that are left unchecked at first. */
const OPT_IN: Readonly<Record<string, true>> = { crop: true, geometry: true }

/** Settings of several parameters that are not one slider with sub-sliders. */
const COMBINED: Readonly<Record<string, Readonly<Record<string, true>>>> = { whiteBalance: { temperature: true, tint: true } }

const INPUT_KINDS: Readonly<Record<InputKind, true>> = { rendered: true, raw: true }

/** The parameters a setting carries: its own with its sub-sliders, or the combined ones. */
function paramsOf(id: string): readonly ParamSpec[] {
	const combined = COMBINED[id] ?? {}
	return PARAMS.filter((spec) => spec.id === id || spec.parent === id || spec.id in combined)
}

/** The setting of one layout entry, or nothing where the kind lacks its parameters. */
function settingOf(kind: InputKind, groupId: string, id: string, label: string | null): readonly CopySetting[] {
	const specs = paramsOf(id)
	if (!specs.every((spec) => spec.inputs?.includes(kind) ?? true)) {
		return []
	}
	return [{ id, label: label ?? specs[0]!.label, params: specs.map((spec) => spec.id), checkedByDefault: !(groupId in OPT_IN) }]
}

/** The groups of one input kind, without those it has no setting of. */
function groupsOf(kind: InputKind): readonly CopyGroup[] {
	return Object.entries(LAYOUT).flatMap(([groupId, entries]) => {
		const settings = Object.entries(entries).flatMap(([id, label]) => settingOf(kind, groupId, id, label))
		return settings.length === 0 ? [] : [{ id: groupId, label: GROUP_LABELS[groupId] ?? settings[0]!.label, settings }]
	})
}

/** The rows of the dialog for each input kind. */
export const COPY_GROUPS = Object.fromEntries((Object.keys(INPUT_KINDS) as InputKind[]) // cast: the keys are the kinds
	.map((kind) => [kind, groupsOf(kind)])) as Readonly<Record<InputKind, readonly CopyGroup[]>> // cast: one entry per kind

/** The settings of one input kind, without their groups. */
export function settingsOf(kind: InputKind): readonly CopySetting[] {
	return COPY_GROUPS[kind].flatMap((group) => group.settings)
}

const EVERY_SETTING: readonly CopySetting[] = Object.values(COPY_GROUPS).flat().flatMap((group) => group.settings)

/** What is checked before the user ever chose. */
export function defaultSelection(): Selection {
	return new Set(EVERY_SETTING.filter((entry) => entry.checkedByDefault).map((entry) => entry.id))
}

/** Whether a setting of this photo is away from neutral; the orientation is not part of the edit. */
function isModified(entry: CopySetting, settings: EditSettings, source: SourceFacts): boolean {
	const ownFields: Readonly<Record<string, boolean>> = {
		crop: settings.crop !== null,
		straighten: (settings.crop?.angle ?? 0) !== 0,
		grayscale: settings.grayscale,
	}
	const unedited = neutral(source).values
	return ownFields[entry.id] ?? entry.params.some((id) => (settings.values[id] ?? unedited[id]) !== unedited[id])
}

/** What each preset checks, in the order a selection is matched against them. */
const PRESETS: Readonly<Record<PresetName, (settings: EditSettings, source: SourceFacts) => readonly CopySetting[]>> = {
	none: () => [],
	all: () => EVERY_SETTING,
	modified: (settings, source) => settingsOf(source.kind).filter((entry) => isModified(entry, settings, source)),
}

/** The selection a preset of the Select menu makes on this photo. */
export function preset(name: PresetName, settings: EditSettings, source: SourceFacts): Selection {
	return new Set(PRESETS[name](settings, source).map((entry) => entry.id))
}

/** The preset this photo's checkboxes show, null for a custom choice; None wins over an empty Modified. */
export function presetOf(selection: Selection, settings: EditSettings, source: SourceFacts): PresetName | null {
	const shown = settingsOf(source.kind)
	return (Object.keys(PRESETS) as PresetName[]).find((name) => { // cast: the keys of PRESETS are the names
		const expected = preset(name, settings, source)
		return shown.every((entry) => selection.has(entry.id) === expected.has(entry.id))
	}) ?? null
}

/** How many of a group's settings are checked. */
export function count(selection: Selection, group: CopyGroup): { readonly checked: number, readonly total: number } {
	return { checked: group.settings.filter((entry) => selection.has(entry.id)).length, total: group.settings.length }
}

/** The state of a group's checkbox. */
export function groupState(selection: Selection, group: CopyGroup): GroupState {
	const { checked, total } = count(selection, group)
	const state = Number(checked > 0) + Number(checked === total)
	return (Object.keys(STATES) as GroupState[]).find((name) => STATES[name] === state)! // cast: the keys are the states
}

/** The selection with the whole group checked, or cleared when it already was. */
export function toggleGroup(selection: Selection, group: CopyGroup): Selection {
	const next = new Set(selection)
	const clear = count(selection, group).checked === group.settings.length
	for (const { id } of group.settings) {
		if (clear) {
			next.delete(id)
		} else {
			next.add(id)
		}
	}
	return next
}

/** The selection with one setting checked or cleared. */
export function toggle(selection: Selection, id: string): Selection {
	const next = new Set(selection)
	if (!next.delete(id)) {
		next.add(id)
	}
	return next
}
