// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta, DecisionField } from './decision.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { SidecarEdit, SidecarFailure } from './sidecar-sync.ts'
import type { StatsCounts } from './stats-counts.ts'
import type { TagChange } from './tag.ts'
import type { UndoGuards } from './undo-guard.ts'
import type { EditWrite } from './xmp/edit-merge.ts'
import type { Reversal, SidecarTrace } from './xmp/edit-take-back.ts'

import { DECISION_FIELDS, deltaOf } from './decision.ts'
import { summedCounts } from './stats-counts.ts'
import { combinedChange } from './tag.ts'
import { expectedBy, guardedBy } from './undo-guard.ts'

type Paths = ReadonlyMap<Picture<ListingEntry>, ReadonlySet<string>>
type DecisionOf = (picture: Picture<ListingEntry>) => Decision
type OrientationOf = (picture: Picture<ListingEntry>) => number
type ReversalsOf = (picture: Picture<ListingEntry>) => readonly Reversal[] | null
type SettingsOf = (picture: Picture<ListingEntry>) => EditWrite
/** What a write counts for each picture (STATS-001). */
export type CountsOf = (picture: Picture<ListingEntry>) => StatsCounts
/** What a pass counts for each picture, without the steps whose fields are all spared. */
export type PassCountsOf = (picture: Picture<ListingEntry>, spared: DecisionDelta) => StatsCounts

/** A write waiting for its pass: its pictures, the decision read when the pass starts with the fields it changed, or the tag change, the paths a picture is limited to and what it counts. */
export interface SidecarStep {
	readonly pictures: readonly Picture<ListingEntry>[]
	readonly decisionOf: DecisionOf | null
	readonly fields?: readonly DecisionField[]
	/** What each picture showed before the undo this step is: the values the undone step wrote (XMP-003.61). */
	readonly undoes?: DecisionOf | undefined
	readonly tags: TagChange | null
	/** The orientation each picture is written with, read when the pass starts (LOUPE-004.4). */
	readonly orientationOf?: OrientationOf | undefined
	/** The edit each picture is written with, read when the pass starts (EDIT-001.6). */
	readonly settingsOf?: SettingsOf | undefined
	/** The saves an undo takes back instead of writing the edit whole; null where none is known (EDIT-004.13). */
	readonly reversalsOf?: ReversalsOf | undefined
	/** Hears what the pass did to each picture's sidecars. */
	readonly onTraces?: ((traces: ReadonlyMap<Picture<ListingEntry>, readonly SidecarTrace[]>) => void) | undefined
	readonly paths?: Paths | undefined
	readonly counts?: CountsOf | undefined
	/** Whether a sidecar changed since it was read fails the write instead of being merged over (EDIT-006.12). */
	readonly asRead?: boolean | undefined
}

interface PictureWrite {
	readonly decisionOf: DecisionOf | null
	readonly fields: readonly DecisionField[]
	readonly guards: UndoGuards
	readonly tags: TagChange | null
	readonly orientationOf: OrientationOf | null
	readonly settingsOf: SettingsOf | null
	/** Of the step that gives `settingsOf`. */
	readonly reversalsOf: ReversalsOf | null
	readonly paths: ReadonlySet<string> | null
}

const NO_WRITE: PictureWrite = { decisionOf: null, fields: [], guards: new Map(), tags: null, orientationOf: null, settingsOf: null, reversalsOf: null, paths: null }

/** The pass that writes the steps together (XMP-003.16): each picture once, with the fields of its steps valued by the latest decision, the tag changes in order, the latest orientation and edit, and the union of its paths. */
export function passOf(steps: readonly SidecarStep[]) {
	const writes = new Map<Picture<ListingEntry>, PictureWrite>()
	for (const step of steps) {
		for (const picture of step.pictures) {
			writes.set(picture, joined(writes.get(picture), step, picture))
		}
	}
	const paths = new Map([...writes].flatMap(([picture, write]) => (write.paths === null ? [] : [[picture, write.paths] as const])))
	/** What the pass writes to the picture's sidecars, its decision read now. */
	function editOf(picture: Picture<ListingEntry>): SidecarEdit {
		const { decisionOf, fields, guards, tags, orientationOf, settingsOf, reversalsOf } = writes.get(picture) ?? NO_WRITE
		const orientation = orientationOf === null ? {} : { orientation: orientationOf(picture) }
		const settings = settingsOf?.(picture)
		const takesBack = reversalsOf?.(picture) ?? null
		const edit = settings === undefined ? {} : { edit: settings, ...(takesBack === null ? {} : { takesBack }) }
		if (decisionOf !== null) {
			const decision = deltaOf(decisionOf(picture), fields)
			const expected = expectedBy(guards, decision)
			const guard = Object.keys(expected).length === 0 ? {} : { expected }
			return tags === null ? { decision, ...guard, ...orientation, ...edit } : { decision, ...guard, tags, ...orientation, ...edit }
		}
		if (tags !== null) {
			return { tags, ...orientation, ...edit }
		}
		if (settings !== undefined) {
			return { ...orientation, ...edit, edit: settings }
		}
		return orientationOf === null ? { tags: { added: [], removed: [] } } : { orientation: orientationOf(picture) }
	}
	/** What the steps count for the picture, added up; a step whose fields a sidecar all spared counts nothing (STATS-001.36). */
	function countsOf(picture: Picture<ListingEntry>, spared: DecisionDelta): StatsCounts {
		return summedCounts(...steps.filter((step) => step.pictures.includes(picture) && !isSpared(step, spared)).map((step) => step.counts?.(picture) ?? {}))
	}
	const asRead = new Set(steps.flatMap((step) => (step.asRead === true ? step.pictures : [])))
	return { pictures: [...writes.keys()], paths, editOf, countsOf, asRead }
}

/** The failure with what its edit wrote, for a retry: the tag change and the decision fields; an edit is not kept, as its screen stays open and saves again (EDIT-004.12). */
export function failureOf(failure: SidecarFailure, edit: SidecarEdit): SidecarFailure {
	const { decision, tags } = edit
	const withTags = tags === undefined ? failure : { ...failure, tags }
	return decision === undefined ? withTags : { ...withTags, fields: DECISION_FIELDS.filter((field) => field in (failure.stated ?? decision)) }
}

/** What a step's write answers: how many of its pictures were written, and the failures of its pictures, paths and fields. */
export function stepResult(step: SidecarStep, failed: readonly SidecarFailure[]) {
	const fields = fieldsOf(step)
	const own = failed.filter(({ picture, path, stated }) => step.pictures.includes(picture) && (step.paths?.get(picture)?.has(path) ?? true)
		&& (stated === undefined || fields.some((field) => field in stated)))
	return { written: step.pictures.filter((picture) => !own.some((failure) => failure.picture === picture)).length, failed: own }
}

/** Whether the step writes decision fields and every one of them was spared. */
function isSpared(step: SidecarStep, spared: DecisionDelta): boolean {
	const fields = fieldsOf(step)
	return fields.length > 0 && fields.every((field) => field in spared)
}

/** The decision fields the step writes. */
function fieldsOf({ decisionOf, fields }: SidecarStep): readonly DecisionField[] {
	return decisionOf === null ? [] : (fields ?? DECISION_FIELDS)
}

/** The picture's write with the step joined: its decision, orientation and edit replace, its fields add up, its tag change follows, its paths add up and no limit wins. */
function joined(before: PictureWrite | undefined, step: SidecarStep, picture: Picture<ListingEntry>): PictureWrite {
	const own = step.paths?.get(picture)
	const tags = before?.tags ?? null
	const fields = fieldsOf(step)
	return {
		decisionOf: step.decisionOf ?? before?.decisionOf ?? null,
		fields: DECISION_FIELDS.filter((field) => fields.includes(field) || before?.fields.includes(field) === true),
		guards: guardedBy(before?.guards ?? new Map(), fields, step.undoes?.(picture) ?? null),
		tags: step.tags === null ? tags : (tags === null ? step.tags : combinedChange(tags, step.tags)),
		orientationOf: step.orientationOf ?? before?.orientationOf ?? null,
		settingsOf: step.settingsOf ?? before?.settingsOf ?? null,
		reversalsOf: (step.settingsOf === undefined ? before?.reversalsOf : step.reversalsOf) ?? null,
		paths: own === undefined || before?.paths === null ? null : new Set([...(before?.paths ?? []), ...own]),
	}
}
