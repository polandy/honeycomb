// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../logic/decision.ts'
import type { FlagState, HeldFlag } from '../logic/flag-settle.ts'
import type { FlagChange, FlagTarget, GroupFlagAnswer, GroupFlagItem, GroupFlagStep } from '../logic/lookalike-flags.ts'
import type { ToastAction } from '../shared/toast.ts'

import { ref, shallowRef } from 'vue'
import { CLEARED } from '../logic/decision-change.ts'
import { changesNaming, flagStep, pickRestStep, pictureFlag, reversed, sameState, stepItems } from '../logic/lookalike-flags.ts'
import { unansweredFlags } from '../logic/unanswered-flags.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { flagsFailedText, flagsSkippedText, stepText, undoneText } from './lookalike-group-text.ts'

/** Whether the group's flags are being read, known, or could not be read (LOUPE-005.18). */
export const FLAGS_PHASE = { READING: 'reading', READY: 'ready', FAILED: 'failed' } as const

/** One of the phases. */
export type FlagsPhase = typeof FLAGS_PHASE[keyof typeof FLAGS_PHASE]

/** A picture's members with the state to show; `instead` limits it to a picture that still shows that state. */
export interface ShownFlag {
	readonly members: readonly number[]
	readonly state: FlagState
	readonly instead?: FlagState
}

/** A step to undo, null once nothing of it was saved, and the one before it. */
interface Undoable {
	step: GroupFlagStep | null
	readonly before: Undoable | null
	takenBack: boolean
}

/** What the group's flags read and save through, and whom they tell. */
export interface LookalikeFlagsContext {
	/** The flag rows the server holds of the files (DECISIONS-001.45). */
	readonly lookup: (fileIds: readonly number[]) => Promise<HeldFlag[]>
	/** Queues whole states behind the saves of the cull, called at once for every step (XMP-008.27). */
	readonly save: (items: readonly GroupFlagItem[]) => Promise<GroupFlagAnswer>
	/** The open cull's own state of a picture it holds, else null. */
	readonly held: (fileId: number) => FlagState | null
	/** Shows states in the open cull, without a step there. */
	readonly show: (flags: readonly ShownFlag[]) => void
	readonly toast: (message: string, action: ToastAction | null) => void
	readonly toastError: (message: string, action: ToastAction | null) => void
}

/** The flags of the group's similar photos: read when it shows, set one step at a time with one undo (LOUPE-005). */
export function useLookalikeFlags(context: LookalikeFlagsContext) {
	const phase = ref<FlagsPhase>(FLAGS_PHASE.READING)
	const states = shallowRef(new Map<number, FlagState>())
	const unanswered = unansweredFlags()
	let reads = 0
	let latest: Undoable | null = null
	let work: Promise<void> = Promise.resolve()

	/** Keeps the steps under way until they are answered. */
	function tracked(job: Promise<void>): Promise<void> {
		work = Promise.all([work, job]).then(() => undefined)
		return job
	}

	/** Shows each change's state after it, here and in the cull. */
	function show(changes: readonly FlagChange[]) {
		states.value = new Map([...states.value, ...changes.map(({ target, after }) => [target.fileId, after] as const)])
		context.show(changes.map(({ target, after }) => ({ members: target.members, state: after })))
	}

	/** The state of a target as the group shows it. */
	const stateOf = (target: Pick<FlagTarget, 'fileId'>): FlagState => states.value.get(target.fileId) ?? CLEARED

	/** Shows each change's state before it again, where the picture still shows the one after it. */
	function putBack(changes: readonly FlagChange[]) {
		const still = changes.filter(({ target, after }) => sameState(stateOf(target), after))
		states.value = new Map([...states.value, ...still.map(({ target, before }) => [target.fileId, before] as const)])
		context.show(changes.map(({ target, before, after }) => ({ members: target.members, state: before, instead: after })))
	}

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

	/** Saves a step already shown, queued at once; puts back what was not saved and answers the saved rest, an undo step when `undoable` is given. */
	async function run(step: GroupFlagStep, undoable: Undoable | null): Promise<GroupFlagStep | null> {
		const number = unanswered.sent(step.changes)
		const { failed, skipped } = await context.save(stepItems(step))
		const lost = changesNaming(step, [...failed, ...skipped])
		const back = unanswered.answered(step.changes, number, lost)
		if (back.length > 0) {
			putBack(back)
		}
		const kept = step.changes.filter((change) => !lost.includes(change))
		const done = kept.length === 0 ? null : { picked: kept.some((change) => change.target === step.picked) ? step.picked : null, changes: kept }
		const undo = undoable !== null && done !== null ? { label: t('honeycomb', 'Undo'), run: () => fireAndLog(takeBack(), 'take back the latest flag step of the group') } : null
		if (failed.length > 0) {
			context.toastError(flagsFailedText(), undo)
		} else if (lost.length > 0) {
			context.toastError(flagsSkippedText(lost.length), undo)
		} else if (done !== null && undoable?.takenBack !== true) {
			context.toast(undoable !== null ? stepText(done) : undoneText(reversed(done)), undo)
		}
		return done
	}

	/** Shows a new step and queues its save at once; it becomes the latest to undo. */
	function start(step: GroupFlagStep | null): Promise<void> {
		if (step === null) {
			return work
		}
		const undoable: Undoable = { step, before: latest, takenBack: false }
		latest = undoable
		show(step.changes)
		return tracked(run(step, undoable).then((done) => void (undoable.step = done)))
	}

	/** Takes back the latest step once, also while its save is unanswered; a failed undo keeps it. */
	function takeBack(): Promise<void> {
		let undoable = latest
		while (undoable !== null && undoable.step === null) {
			undoable = undoable.before
		}
		latest = null
		if (undoable === null || undoable.step === null) {
			return work
		}
		const taken = undoable
		taken.takenBack = true
		const back = reversed(undoable.step)
		show(back.changes)
		return tracked(run(back, null).then((done) => {
			if (done === null) {
				taken.takenBack = false
				latest ??= taken
			}
		}))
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
		undo: takeBack,
		/** Waits for the steps under way. */
		settled: () => work,
	}
}
