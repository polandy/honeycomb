// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../logic/decision.ts'
import type { FlagState, HeldFlag } from '../logic/flag-settle.ts'
import type { FlagChange, FlagTarget, GroupFlagItem, GroupFlagStep } from '../logic/lookalike-flags.ts'
import type { ToastAction } from '../shared/toast.ts'

import { ref, shallowRef } from 'vue'
import { CLEARED } from '../logic/decision-change.ts'
import { changesNaming, flagStep, pickRestStep, pictureFlag, reversed, stepItems } from '../logic/lookalike-flags.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { flagsFailedText, flagsSkippedText, stepText, undoneText } from './lookalike-group-text.ts'

/** Whether the group's flags are being read, known, or could not be read (LOUPE-005.18). */
export const FLAGS_PHASE = { READING: 'reading', READY: 'ready', FAILED: 'failed' } as const

/** One of the phases. */
export type FlagsPhase = typeof FLAGS_PHASE[keyof typeof FLAGS_PHASE]

/** A picture's members with the state the cull now shows. */
export interface SavedFlag {
	readonly members: readonly number[]
	readonly state: FlagState
}

/** What the group's flags read and save through, and whom they tell. */
export interface LookalikeFlagsContext {
	/** The flag rows the server holds of the files (DECISIONS-001.45). */
	readonly lookup: (fileIds: readonly number[]) => Promise<HeldFlag[]>
	/** Saves whole states, answering the saved and the skipped ids (DECISIONS-001.23). */
	readonly save: (items: readonly GroupFlagItem[]) => Promise<{ readonly saved: readonly number[], readonly skipped: readonly { readonly fileId: number }[] }>
	/** The open cull's own state of a picture it holds, else null. */
	readonly held: (fileId: number) => FlagState | null
	/** Shows saved states in the open cull, without a step there. */
	readonly saved: (flags: readonly SavedFlag[]) => void
	readonly toast: (message: string, action: ToastAction | null) => void
	readonly toastError: (message: string, action: ToastAction | null) => void
}

/** The flags of the group's similar photos: read when it shows, set one step at a time with one undo (LOUPE-005). */
export function useLookalikeFlags(context: LookalikeFlagsContext) {
	const phase = ref<FlagsPhase>(FLAGS_PHASE.READING)
	const states = shallowRef(new Map<number, FlagState>())
	let reads = 0
	let latest: GroupFlagStep | null = null
	let work: Promise<void> = Promise.resolve()

	/** Queues work after what runs, so steps save in order. */
	const queued = (job: () => Promise<void>): Promise<void> => (work = work.then(job))

	/** Shows each change's state after it, or before it when `back`. */
	function show(changes: readonly FlagChange[], back = false) {
		const next = new Map(states.value)
		changes.forEach((change) => next.set(change.target.fileId, back ? change.before : change.after))
		states.value = next
	}

	/** The state of a target as the group shows it. */
	const stateOf = (target: Pick<FlagTarget, 'fileId'>): FlagState => states.value.get(target.fileId) ?? CLEARED

	/** Reads the targets' flags, the cull's own for those it holds; a later read drops an older one. */
	async function read(targets: readonly FlagTarget[]): Promise<void> {
		const read = ++reads
		phase.value = FLAGS_PHASE.READING
		const asked = targets.filter((target) => context.held(target.fileId) === null)
		try {
			const rows = asked.length === 0 ? [] : await context.lookup(asked.flatMap((target) => target.members))
			if (read === reads) {
				states.value = new Map(targets.map((target) => [target.fileId, context.held(target.fileId) ?? pictureFlag(target.members, rows)]))
				phase.value = FLAGS_PHASE.READY
			}
		} catch (error) {
			logger.warn('Could not read the flags of the similar photos', { error })
			if (read === reads) {
				phase.value = FLAGS_PHASE.FAILED
			}
		}
	}

	/** Saves a step already shown; puts back what was not saved and answers the saved rest, an undo step when `undoable`. */
	async function run(step: GroupFlagStep, undoable: boolean): Promise<GroupFlagStep | null> {
		let skippedIds: number[]
		try {
			skippedIds = (await context.save(stepItems(step))).skipped.map((item) => item.fileId)
		} catch (error) {
			logger.error('Could not save the flags of the similar photos', { error })
			show(step.changes, true)
			context.toastError(flagsFailedText(), null)
			return null
		}
		const skipped = changesNaming(step, skippedIds)
		show(skipped, true)
		const kept = step.changes.filter((change) => !skipped.includes(change))
		const done = kept.length === 0 ? null : { picked: kept.some((change) => change.target === step.picked) ? step.picked : null, changes: kept }
		if (done !== null) {
			context.saved(kept.map((change) => ({ members: change.target.members, state: change.after })))
		}
		const undo = undoable && done !== null ? { label: t('honeycomb', 'Undo'), run: () => fireAndLog(queued(takeBack), 'take back the latest flag step of the group') } : null
		if (skipped.length > 0) {
			context.toastError(flagsSkippedText(skipped.length), undo)
		} else if (done !== null) {
			context.toast(undoable ? stepText(done) : undoneText(reversed(done)), undo)
		}
		return done
	}

	/** Shows a new step at once and saves it after the steps under way; it becomes the latest to undo. */
	function start(step: GroupFlagStep | null): Promise<void> {
		if (step === null) {
			return work
		}
		show(step.changes)
		return queued(async () => {
			latest = await run(step, true) ?? latest
		})
	}

	/** Takes back the latest step once; a failed undo keeps it. */
	async function takeBack(): Promise<void> {
		const step = latest
		latest = null
		if (step === null) {
			return
		}
		const back = reversed(step)
		show(back.changes)
		if (await run(back, false) === null) {
			latest = step
		}
	}

	return {
		phase,
		stateOf,
		read,
		/** Sets one picture's flag (LOUPE-005.13). */
		flag: (target: FlagTarget, flag: Flag) => start(flagStep({ target, before: stateOf(target) }, flag)),
		/** Picks the focused picture, or none, and rejects the others (LOUPE-005.14). */
		pickRest: (focused: FlagTarget | null, others: readonly FlagTarget[]) => start(pickRestStep(focused === null ? null : { target: focused, before: stateOf(focused) }, others.map((target) => ({ target, before: stateOf(target) })))),
		/** Takes back the latest step once (LOUPE-005.15). */
		undo: () => queued(takeBack),
		/** Waits for the steps under way. */
		settled: () => work,
	}
}
