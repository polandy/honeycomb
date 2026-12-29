// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionField, Flag, StoredDecision } from '../logic/decision.ts'
import type { FailedField, FailedWrites, Rewrite } from '../logic/failed-writes.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { GroupFlagAnswer, GroupFlagItem } from '../logic/lookalike-flags.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { CountSign } from '../logic/stats-counts.ts'
import type { WriteOutcome } from '../logic/unanswered-fields.ts'
import type { ShownDecisions } from './cull-core.ts'
import type { useCullFlags } from './cull-flags.ts'

import { computed, readonly, shallowRef } from 'vue'
import { changedFields, decisionsAt, takenBack } from '../logic/decision-change.ts'
import { FLAG_FIELDS, pictureDecision, UNDECIDED } from '../logic/decision.ts'
import { failedFields, retryPlan, withFailed } from '../logic/failed-writes.ts'
import { withHeldFlags } from '../logic/flag-settle.ts'
import { memberIds } from '../logic/pairing.ts'
import { countsByRow, fieldCounts, flagCounts } from '../logic/stats-counts.ts'
import { unansweredFields, WRITE_FAILED, WRITE_UNKNOWN } from '../logic/unanswered-fields.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** What the writes read of the open cull of Nextcloud folders. */
export interface CullWriteState {
	readonly decisions: ShownDecisions
	/** The listed picture a file id belongs to, from the listing's index. */
	readonly pictureOf: (fileId: PictureId) => Picture<ListingEntry> | undefined
	/** Whether a step on the picture is saved and written through (XMP-008.12). */
	readonly writesThrough: (picture: Picture<ListingEntry>) => boolean
	/** Whether the flag fields are written through to the sidecars too (XMP-003.43). */
	readonly writeFlags: () => boolean
	/** Hears which photos got their flag back, and the flag each had been given. */
	readonly onFlagsNotSaved: (taken: readonly FlagTakenBack[]) => void
	/** Decides the field's value again on the pictures, as an ordinary decision. */
	readonly redo: (field: DecisionField, to: Decision[DecisionField], pictures: readonly Picture<ListingEntry>[]) => void
}

/** A photo whose flag save failed: the flag it is back to and the one it was given. */
export interface FlagTakenBack {
	readonly picture: Picture<ListingEntry>
	readonly from: Flag
	readonly to: Flag
}

/** Writes that answer together: one rows' flags and sidecars, or everything a retry starts. */
interface Round {
	failed: boolean
}

/** How the write of each file ended: failed when one of its sidecars was not written, else saved but for what a sidecar states otherwise. */
function outcomesOf(failed: readonly SidecarFailure[]): (fileId: PictureId) => WriteOutcome {
	const outcomes = new Map<PictureId, WriteOutcome>()
	for (const { picture, stated } of failed) {
		for (const fileId of memberIds(picture)) {
			const before = outcomes.get(fileId)
			outcomes.set(fileId, stated === undefined || before === WRITE_FAILED ? WRITE_FAILED : { stated: { ...(typeof before === 'object' ? before.stated : {}), ...stated } })
		}
	}
	return (fileId) => outcomes.get(fileId) ?? { stated: {} }
}

/** The Nextcloud-only writes of a step's rows: flags to the flag table, the other fields to the sidecars. */
export function useCullWrites(flags: ReturnType<typeof useCullFlags>, sidecars: SidecarWrites, state: CullWriteState) {
	/** Whether the last write that answered was taken back, until the next one succeeds (XMP-008.22). */
	const notSaved = shallowRef(false)
	/** How many writes answered with a failure, so a folder switch sees those of its flush (XMP-008.26). */
	const failures = shallowRef(0)
	const unanswered = unansweredFields()
	const decisionOf = (picture: Picture<ListingEntry>) => pictureDecision(picture, state.decisions.decided.value)
	/** What failed since the last write that succeeded, for *Try again* (BROWSE-003.32). */
	const failed = shallowRef<FailedWrites>(new Map())
	/** The round of the retry whose writes are being started. */
	let retryRound: Round | null = null
	const planned = () => retryPlan(failed.value, (fileId) => (state.pictureOf(fileId) === undefined ? null : state.decisions.decided.value.get(fileId) ?? UNDECIDED), (field) => state.writeFlags() || !FLAG_FIELDS.includes(field))
	const retrySave = computed(() => (planned() === null ? null : retry))

	/** Saves the flags of the rows changed from `before` and writes their fields through with what they count, by the sign; a failed save, or a failed write of a field other than a flag, is taken back: a flag to the server's state where it holds another, a field to what the sidecars last held (XMP-003.37, .38, .44, .61, XMP-008.15, .17, .28, STATS-001). */
	function write(rows: readonly StoredDecision[], before: ReadonlyMap<PictureId, Decision>, sign: CountSign) {
		const answered = answeredIn(retryRound ?? { failed: false })
		const fields = changedFields(rows, before)
		const written = [...new Set(rows.flatMap(({ fileId }) => state.pictureOf(fileId) ?? []))].filter((picture) => state.writesThrough(picture))
		const after = decisionsAt(state.decisions.decided.value, written.flatMap(memberIds))
		const writtenRows = rowsOf(rows, written)
		const flagFields = fields.filter((field) => FLAG_FIELDS.includes(field))
		const sidecarFields = fields.filter((field) => !FLAG_FIELDS.includes(field))
		const writtenFields = state.writeFlags() ? [...flagFields, ...sidecarFields] : sidecarFields
		if (writtenRows.length > 0 && flagFields.length > 0) {
			fireAndLog(flags.save(writtenRows, countsByRow(written, writtenRows, (picture) => flagCounts(pictureDecision(picture, before).flag, pictureDecision(picture, after).flag))).then((notSavedIds) => {
				const back = written.filter((picture) => memberIds(picture).some((fileId) => notSavedIds.has(fileId)))
				answered(back.length > 0)
				if (back.length > 0) {
					const restored = withHeldFlags(before, notSavedIds)
					takeBack(rowsOf(writtenRows, back), restored, flagFields)
					note(failedFields(rowsOf(writtenRows, back), flagFields, state.decisions.decided.value).filter(({ from, to }) => from !== to))
					state.onFlagsNotSaved(back.map((picture) => ({ picture, from: pictureDecision(picture, restored).flag, to: pictureDecision(picture, after).flag })))
				}
			}), 'Could not save the flags')
		}
		if (written.length > 0 && writtenFields.length > 0) {
			unanswered.sent(writtenRows, before, sidecarFields)
			const settle = (outcomeOf: (fileId: PictureId) => WriteOutcome) => show(unanswered.answered(state.decisions.decided.value, writtenRows, sidecarFields, outcomeOf))
			sidecars.write(written, decisionOf, writtenFields, undefined, (picture) => fieldCounts(pictureDecision(picture, before), pictureDecision(picture, after), sign), sign < 0 ? (picture) => pictureDecision(picture, before) : undefined).then(({ failed }) => {
				answered(failed.length > 0)
				settle(outcomesOf(failed))
				noteUnsaved(writtenRows, writtenFields, outcomesOf(failed))
			}, (error: unknown) => {
				answered(true)
				settle(() => WRITE_UNKNOWN)
				noteUnsaved(writtenRows, writtenFields, () => WRITE_UNKNOWN)
				logger.error('Could not write the sidecars; the photos show them as changed', { error })
			})
		}
	}

	/** Saves flags given outside the cull's steps, by the loupe's group, in the same queue; answers the files a failed save left and those the server skipped (XMP-008.27). */
	async function saveFlags(items: readonly GroupFlagItem[]): Promise<GroupFlagAnswer> {
		const notSavedIds = [...(await flags.save(items, new Map(items.flatMap(({ fileId, counts }) => (counts === undefined ? [] : [[fileId, counts] as const]))))).keys()]
		settled(notSavedIds.length > 0, notSavedIds.length > 0)
		// The group keeps its own state, so after its failed save nothing here is the last change.
		failed.value = new Map()
		return { failed: notSavedIds.filter((fileId) => !flags.wasSkipped(fileId)), skipped: notSavedIds.filter(flags.wasSkipped) }
	}

	/** Records the answers of one round's writes, which stays not saved once one of them failed. */
	function answeredIn(round: Round) {
		return (bad: boolean) => settled(bad, round.failed ||= bad)
	}

	/** Records a write's answer; a success forgets what failed before it. */
	function settled(bad: boolean, stillNotSaved: boolean) {
		failures.value += bad ? 1 : 0
		notSaved.value = stillNotSaved
		if (!stillNotSaved) {
			failed.value = new Map()
		}
	}

	/** Keeps the failed fields for a retry. */
	function note(fields: readonly FailedField[]) {
		failed.value = withFailed(failed.value, fields)
	}

	/** Keeps the fields of the files whose sidecar write was not saved. */
	function noteUnsaved(rows: readonly StoredDecision[], fields: readonly DecisionField[], outcomeOf: (fileId: PictureId) => WriteOutcome) {
		note(failedFields(rows.filter(({ fileId }) => typeof outcomeOf(fileId) === 'string'), fields, state.decisions.decided.value))
	}

	/** Saves once more what is still not saved; a second call finds nothing left. */
	function retry() {
		const plan = planned()
		if (plan === null) {
			return
		}
		failed.value = new Map()
		// All writes of one retry share a round, so a later success hides no failure.
		retryRound = { failed: false }
		for (const { field, to, fileIds } of plan.redo) {
			state.redo(field, to, picturesOf(fileIds))
		}
		for (const group of plan.rewrite) {
			rewrite(group, answeredIn(retryRound))
		}
		retryRound = null
	}

	/** Writes the sidecars that only lag behind what is shown. */
	function rewrite({ fields, fileIds }: Rewrite, answered: (bad: boolean) => void) {
		const pictures = picturesOf(fileIds).filter((picture) => state.writesThrough(picture))
		if (pictures.length === 0) {
			return
		}
		const rows = pictures.flatMap((picture) => memberIds(picture).map((fileId) => ({ fileId, ...decisionOf(picture) })))
		const ended = (bad: boolean, outcomeOf: (fileId: PictureId) => WriteOutcome) => {
			answered(bad)
			noteUnsaved(rows, fields, outcomeOf)
		}
		sidecars.write(pictures, decisionOf, fields).then(({ failed: unsaved }) => ended(unsaved.length > 0, outcomesOf(unsaved)), (error: unknown) => {
			ended(true, () => WRITE_UNKNOWN)
			logger.error('Could not write the sidecars again', { error })
		})
	}

	/** The listed pictures of the file ids, each once. */
	function picturesOf(fileIds: readonly PictureId[]): Picture<ListingEntry>[] {
		return [...new Set(fileIds.flatMap((fileId) => state.pictureOf(fileId) ?? []))]
	}

	/** The rows of the pictures' members. */
	function rowsOf(rows: readonly StoredDecision[], of: readonly Picture<ListingEntry>[]): StoredDecision[] {
		const fileIds = new Set(of.flatMap(memberIds))
		return rows.filter(({ fileId }) => fileIds.has(fileId))
	}

	/** Takes the fields of the written rows back where they still hold what was written. */
	function takeBack(written: readonly StoredDecision[], before: ReadonlyMap<PictureId, Decision>, fields: readonly DecisionField[]) {
		show(takenBack(state.decisions.decided.value, written, before, fields))
	}

	/** Shows the rows, if any. */
	function show(rows: readonly StoredDecision[]) {
		if (rows.length > 0) {
			state.decisions.put(rows)
		}
	}

	return { write, saveFlags, retrySave, notSaved: readonly(notSaved), failures: readonly(failures) }
}
