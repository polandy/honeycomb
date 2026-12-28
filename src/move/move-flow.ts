// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { UnkeptReplace } from '../logic/move-permanent.ts'
import type { ConflictChoice, MoveRequestFile, PlannedPicture } from '../logic/move-plan.ts'
import type { MoveReport } from '../logic/move-report.ts'
import type { MoveMissing, MoveStep } from '../logic/move-steps.ts'
import type { NewNamesFilter } from '../logic/new-names.ts'
import type { Picture } from '../logic/pairing.ts'
import type { RunEnd } from '../shared/feedback.ts'
import type { MoveFlowContext } from './move-flow-context.ts'
import type { HeldPictures } from './move-fresh.ts'

import { computed, ref, shallowRef, toRaw } from 'vue'
import { TrashBinOffError } from '../api/index.ts'
import { browserOffset, inViewOrder, moveCounts, nameCandidates } from '../logic/move-candidates.ts'
import { landingSegments } from '../logic/move-landing.ts'
import { mergeMoveReports, permanentPlan, retryPlan, unkeptReplaces } from '../logic/move-permanent.ts'
import { moveRequest, planMove } from '../logic/move-plan.ts'
import { MOVE_STOPS, moveReport, undoneEntries, undoRequest } from '../logic/move-report.ts'
import { advance, preselectedTarget } from '../logic/move-steps.ts'
import { addRecent, targetChips, toggleFavourite as toggled } from '../logic/move-targets.ts'
import { parseNameTemplate } from '../logic/name-template/parse.ts'
import { FOLDER_PRESETS, joinTemplate } from '../logic/name-template/patterns.ts'
import { sendInChunks, stoppedResults } from '../logic/request-chunks.ts'
import { followReplaced } from '../logic/trash-report.ts'
import { noAnswerText, stoppedText } from '../shared/feedback-text.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t, uiLanguage } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { reloadAction } from '../shared/reload-action.ts'
import { useJobCode } from './job-code.ts'
import { freshFindings, heldAgain, trackAnswers } from './move-fresh.ts'
import { useMoveRun } from './move-run.ts'
import { useMoveTarget } from './move-target.ts'
import { useMoveTemplate } from './move-template.ts'
import { movedBackText, movedOfText, movedText, moveFailedText, movingRunsText } from './move-text.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** The move dialog, its move summary, the move and its undo (`docs/dev/plan.md` Moving pictures, MOVE-004). */
export function useMoveFlow(context: MoveFlowContext) {
	const pictures = shallowRef<Pictures | null>(null)
	const latest = shallowRef<ReadonlyMap<Picture<ListingEntry>, Picture<ListingEntry>>>(new Map())
	const step = ref<MoveStep>(1)
	const filter = ref<NewNamesFilter>('all')
	const report = shallowRef<MoveReport | null>(null)
	const busy = ref(false)
	let held: MoveReport | null = null
	let last: { plan: readonly PlannedPicture[], to: string, listing: unknown } | null = null
	const run = useMoveRun({ open: () => {
		report.value = held
		held = null
	} })
	const { progress } = run
	const sending = trackAnswers(context.move)
	const warning = shallowRef<UnkeptReplace[] | null>(null)
	let pending: { done: MoveReport, plan: readonly PlannedPicture[], to: string, listing: unknown } | null = null

	const template = useMoveTemplate(context.settings)
	const job = useJobCode(context.settings, () => template.usesJob.value)
	const named = computed(() => {
		const shown = pictures.value ?? []
		const parsed = template.template.value
		if (parsed === null) {
			return []
		}
		const named = nameCandidates(shown.map((picture) => latest.value.get(picture) ?? picture), parsed, job.code.value, uiLanguage(), context.offset ?? browserOffset)
		return named.map((each, index) => ({ ...each, picture: shown[index]! }))
	})
	const moving = useMoveTarget(context.probe, () => (job.ready.value ? named.value : []), fail)
	const { target, existing, leaving, choices } = moving
	const candidates = computed(() => named.value.filter((each) => !leaving.value.has(each.picture)))
	const plan = computed(() => (target.value === null || existing.value === null
		? null
		: planMove(target.value, candidates.value.map((each) => each.candidate), existing.value, (index) => choices.value.get(candidates.value[index]!.picture) ?? 'suffix')))
	const counts = computed(() => (plan.value === null ? { files: 0, conflicts: 0 } : moveCounts(plan.value)))
	const conflicted = computed(() => (plan.value ?? []).flatMap((planned, index) => (planned.inConflict ? [candidates.value[index]!.picture] : [])))
	const allChoice = computed(() => {
		const all = new Set(conflicted.value.map((picture) => choices.value.get(picture) ?? 'suffix'))
		return all.size === 1 ? [...all][0]! : null
	})
	const ready = computed(() => plan.value !== null && counts.value.files > 0 && job.ready.value && !moving.probing.value && !busy.value)
	/** What the move still lacks, in the order of the dialog. */
	const missing = computed(() => {
		const lacking: [MoveMissing, boolean][] = [['target', target.value === null], ['job', !job.ready.value], ['folder', template.folderProblem.value !== null], ['file', template.fileProblem.value !== null]]
		return lacking.flatMap(([input, lacks]) => (lacks ? [input] : []))
	})
	const attempted = ref(false)
	const first = computed(() => named.value[0] ?? null)
	/** Each folder preset with the folders it gives the first picture, e.g. `2026/05/Zoo/` (MOVE-004.25). */
	const folderExamples = computed(() => FOLDER_PRESETS.map(({ preset, pattern }) => {
		const shown = pictures.value?.[0]
		const parsed = parseNameTemplate(joinTemplate(pattern, 'x.{ext}'))
		const folder = shown === undefined || !parsed.ok ? '' : nameCandidates([latest.value.get(shown) ?? shown], parsed.template, job.code.value, uiLanguage(), context.offset ?? browserOffset)[0]!.folder
		return { preset, example: folder === '' ? '' : `${folder}/` }
	}))
	const chips = computed(() => targetChips(context.settings().moveFavourites, context.settings().moveRecent))
	const favourite = computed(() => target.value !== null && context.settings().moveFavourites.includes(target.value))

	/** Opens the dialog on the pictures in view order, if any. */
	function open(chosen: Pictures) {
		if (chosen.length === 0) {
			return
		}
		if (run.state.value !== null) {
			context.toast(movingRunsText())
			return
		}
		pictures.value = inViewOrder(chosen, context.view())
		job.reset()
		attempted.value = false
		step.value = 1
		filter.value = 'all'
		template.reset()
		refresh()
		moving.reset()
		const preselected = preselectedTarget(context.settings().moveRecent, context.blocked?.() ?? [])
		if (preselected !== null) {
			moving.choose(preselected)
		}
	}

	/** Opens the next step unless an earlier step lacks an input, else opens that step and names it (MOVE-004.24, .30). */
	function next() {
		const to = Math.min(step.value + 1, 3) as MoveStep
		if (passes(to)) {
			step.value = to
		}
	}

	/** Whether nothing before the step is missing; else opens the step that lacks it and names it. */
	function passes(to: MoveStep | 4): boolean {
		const result = advance(to, missing.value)
		if (!result.ok) {
			step.value = result.step
			attempted.value = true
			job.ask()
		}
		return result.ok
	}

	/** Opens the dialog on the loupe's photo, else on the chosen pictures, else on the focused tile. */
	function openShown(chosen: Pictures, focused: () => number) {
		const loupe = context.loupe.value
		const shown = loupe === null ? context.view()[focused()] : toRaw(loupe.pictures[loupe.index])
		open(loupe === null && chosen.length > 0 ? chosen : [shown].filter((each) => each !== undefined))
	}

	/** Takes in honeycomb's sidecar saves since the listing; the dialog keeps the pictures it opened on (MOVE-004.19). */
	function refresh() {
		latest.value = new Map((pictures.value ?? []).map((picture) => [picture, context.current(picture)]))
	}

	/** Takes in the sidecars other programs added since the listing; answers the pictures to leave (MOVE-004.42, .43). */
	async function refreshFromServer() {
		const { added, held } = await freshFindings(candidates.value.map(({ picture }) => latest.value.get(picture)!), context.check, sending.unanswered)
		latest.value = new Map([...latest.value].map(([picture, now]) => [picture, added.has(now) ? { ...now, sidecars: [...now.sidecars, ...added.get(now)!] } : now]))
		return held
	}

	/** Closes the dialog. */
	function close() {
		pictures.value = null
		moving.reset()
	}

	/** Makes the folder the target and probes the folders the move writes into. */
	function choose(path: string) {
		moving.choose(path)
	}

	/** Chooses the chip with the number key, if there is one. */
	function chooseKey(key: number) {
		const chip = chips.value[key - 1]
		if (chip !== undefined) {
			choose(chip.path)
		}
	}

	/** Closes the dialog and says why nothing moved. */
	function fail(error: unknown) {
		const said = moveFailedText(error)
		run.end('failed', said)
		close()
		context.error(said, error instanceof TrashBinOffError ? null : reloadAction(context.reload))
	}

	/** Sends the pictures in chunks; throws when the first request fails, logs a later failure (ADR 0029). */
	async function send(request: readonly (readonly MoveRequestFile[])[], what: string, onProgress: (done: number) => void = () => {}, move = context.move) {
		const sent = await sendInChunks(request, move, onProgress, context.chunks, { stopped: () => run.state.value === 'stopping' })
		if (sent.failure !== null && sent.answers.length === 0) {
			throw sent.failure.error
		}
		if (sent.failure !== null) {
			logger.error(`Stopped the ${what} after a failed request`, { error: sent.failure.error })
		}
		return sent
	}

	/** Sends the planned pictures but the held ones, keeping their progress in the move record, and takes the moved files out of the listing and the loupe. */
	async function sendPlan(planned: readonly PlannedPicture[], left: HeldPictures, permanent?: ReadonlySet<number>) {
		const sent = planned.filter((picture) => picture.sent).map((picture) => picture.files.map(({ file }) => file))
		const request = moveRequest(planned.filter(({ files }) => !left.has(files[0]!.file.picture)), permanent)
		const record = context.record
		record?.start(request.flat().map(({ fileId }) => fileId))
		const answered = await send(request, 'move', run.tick, async (chunk) => {
			const answers = await sending.move(chunk)
			record?.answered(answers)
			return answers
		}).finally(() => record?.end())
		const kept = sent.flat().flatMap(({ entry, picture }) => (left.has(picture) ? [[entry.fileId, left.get(picture)!] as const] : []))
		const done = moveReport(sent, answered.answers, new Map([...stoppedResults(answered, MOVE_STOPS), ...kept]))
		const replaced = context.removeFiles(new Set(done.moved.filter((file) => file.path !== file.from).map((file) => file.file.entry.fileId)))
		const loupe = toRaw(context.loupe.value)
		context.loupe.value = loupe === null ? null : followReplaced(loupe.pictures, loupe.index, replaced)
		return done
	}

	/** The pictures a plan sends, which the grid dims while they are in flight. */
	function pictureSet(planned: readonly PlannedPicture[]) {
		return new Set(candidates.value.filter((_, index) => planned[index]?.sent === true).map((each) => each.picture))
	}

	/** Sends the plan; warns first about a replace the trash bin would not keep (ADR 0048), else finishes. */
	async function confirm() {
		if (!passes(4) || !ready.value) {
			return
		}
		busy.value = true
		sending.unanswered.clear()
		const to = target.value!
		const listing = context.listing?.()
		const first = plan.value!
		run.begin(pictureSet(first), first.filter((picture) => picture.sent).length, to)
		try {
			await context.flush()
			refresh()
			const left = await refreshFromServer()
			const planned = plan.value!
			last = { plan: planned, to, listing }
			const done = await sendPlan(planned, left)
			close()
			const unkept = unkeptReplaces(planned, done)
			if (unkept.length > 0) {
				pending = { done, plan: planned, to, listing }
				warning.value = unkept
				return
			}
			finish(done, to, listing)
		} catch (error) {
			logger.error('Could not move the photos', { error })
			fail(error)
		} finally {
			busy.value = false
			run.clear()
		}
	}

	/** Sends the failed and unsent files of the report again, as a run in the background, and finishes with both reports. */
	async function retry() {
		const done = report.value ?? held
		if (busy.value || last === null || done === null || done.failed.length === 0) {
			return
		}
		const { plan: planned, to, listing } = last
		const again = retryPlan(planned, done)
		report.value = null
		held = null
		busy.value = true
		run.begin(new Set(again.flatMap((picture) => picture.files.map(({ file }) => file.picture))), again.length, to, true)
		try {
			finish(mergeMoveReports(done, await sendPlan(again, await heldAgain(again, done.moved, context.check, sending.unanswered))), to, listing)
		} catch (error) {
			logger.error('Could not move the failed files again', { error })
			finish(done, to, listing)
			fail(error)
		} finally {
			busy.value = false
			run.clear()
		}
	}

	/** Sends the warned pictures again, each unkept replace marked permanent, and finishes with both reports. */
	async function replacePermanently() {
		if (busy.value || pending === null) {
			return
		}
		busy.value = true
		const { done, plan: planned, to, listing } = pending
		const unkept = warning.value!
		const again = permanentPlan(planned, unkept)
		run.begin(new Set(), again.length, to)
		try {
			const resent = await sendPlan(again, await heldAgain(again, done.moved, context.check, sending.unanswered), new Set(unkept.map(({ file }) => file.entry.fileId)))
			finish(mergeMoveReports(done, resent), to, listing)
		} catch (error) {
			logger.error('Could not replace the files permanently', { error })
			finish(done, to, listing)
			fail(error)
		} finally {
			busy.value = false
			run.clear()
		}
	}

	/** Leaves the warned pictures where they are and finishes with the first report. */
	function cancelWarning() {
		if (busy.value || pending === null) {
			return
		}
		finish(pending.done, pending.to, pending.listing)
	}

	/** Remembers the target, ends the run done, partial, stopped or failed, and says so with *Undo* where the way back exists (MOVE-004.40). */
	function finish(done: MoveReport, to: string, listing: unknown) {
		pending = null
		warning.value = null
		if (done.moved.length > 0) {
			context.updateSettings({ moveRecent: addRecent(context.settings().moveRecent, to), ...job.remembered(), ...template.remembered() })
		}
		const undoing = undoRequest(done).length > 0 ? { label: t('honeycomb', 'Undo'), run: () => fireAndLog(undo(done, listing), 'Could not undo the move') } : null
		const ended = endOf(done)
		if (ended === 'done') {
			report.value = null
			context.toast(movedText(done, to), undoing)
			run.end(ended, movedText(done, to))
			return
		}
		const unanswered = done.failed.some(({ result }) => result === 'noAnswer')
		const said = ended === 'stopped' ? stoppedText(movedOfText(done.pictures, last?.plan.filter((picture) => picture.sent).length ?? run.total(), to)) : movedText(done, to)
		if (run.background.value) {
			held = done
		} else {
			report.value = done
		}
		context.error(unanswered ? `${said}. ${noAnswerText()}` : said, unanswered ? reloadAction(context.reload) : undoing)
		run.end(ended, said)
	}

	/** How a move ended: stopped when Stop left files unsent, failed when nothing moved, else partial. */
	function endOf(done: MoveReport): RunEnd {
		if (done.failed.length === 0) {
			return 'done'
		}
		if (run.stopped() && done.failed.some(({ result }) => result === 'notSent')) {
			return 'stopped'
		}
		return done.moved.length === 0 ? 'failed' : 'partial'
	}

	/** Moves the files of the move back and shows them again, if the listing is still the one they left. */
	async function undo(done: MoveReport, listing: unknown) {
		try {
			await context.flush()
			const { answers, unanswered, unsent } = await send(undoRequest(done), 'undo')
			const { entries, failed } = undoneEntries(done, answers)
			if (context.listing?.() === listing) {
				context.restoreFiles(entries)
			}
			context.toast(movedBackText(entries.length, failed + [...unanswered, ...unsent].flat().length))
		} catch (error) {
			logger.error('Could not move the photos back', { error })
			context.error(moveFailedText(error))
		}
	}

	return {
		/** The dialog's pictures; hidden, not dropped, while the move that needs them runs in the background. */
		pictures: computed(() => (run.state.value !== null && run.background.value ? null : pictures.value)),
		step,
		filter,
		target,
		named,
		leaving,
		plan,
		counts,
		allChoice,
		chips,
		favourite,
		report,
		warning,
		busy,
		progress,
		state: run.state,
		runText: run.text,
		inFlight: run.inFlight,
		job: run.job,
		stop: run.stop,
		/** Closes the dialog and lets the running move go on as a job (MOVE-004.39). */
		background: () => {
			if (run.state.value !== null) {
				run.background.value = true
			}
		},
		retry,
		/** Why a move cannot start now: one runs already. */
		blockedReason: computed(() => (run.state.value === null ? null : movingRunsText())),
		/** Why an action on the pictures must wait: a photo is in flight. */
		conflict: (chosen: Pictures) => (chosen.some((picture) => run.inFlight.value.has(picture)) ? movingRunsText() : null),
		jobCode: job,
		template,
		probing: moving.probing,
		ready,
		/** The first missing input, once the user tried to go on. */
		notice: computed(() => (attempted.value ? missing.value[0] ?? null : null)),
		landing: computed(() => (target.value === null ? [] : landingSegments(target.value, first.value?.candidate.rendered[0]?.folder ?? '', moving.folders.value))),
		folderExamples,
		firstName: computed(() => first.value?.name ?? []),
		firstExtension: computed(() => first.value?.candidate.rendered[0]?.extension ?? ''),
		open,
		/** Opens the step from the step bar; only Next and Move check what is missing (MOVE-004.30). */
		go: (to: MoveStep) => {
			step.value = to
		},
		next,
		back: () => {
			step.value = Math.max(step.value - 1, 1) as MoveStep
		},
		/** Opens *New names* with the filter. */
		showFiltered: (shown: NewNamesFilter) => {
			filter.value = shown
			step.value = 2
		},
		openShown,
		close,
		choose,
		chooseKey,
		toggleFavourite: () => {
			context.updateSettings({ moveFavourites: toggled(context.settings().moveFavourites, target.value!) })
		},
		setChoice: (picture: Picture<ListingEntry>, choice: ConflictChoice) => {
			choices.value = new Map([...choices.value, [picture, choice]])
		},
		setAll: (choice: ConflictChoice) => {
			choices.value = new Map(conflicted.value.map((picture) => [picture, choice]))
		},
		confirm,
		replacePermanently,
		cancelWarning,
		closeReport: () => {
			report.value = null
		},
	}
}

/** The move flow a screen opens and its dialogs show. */
export type MoveFlow = ReturnType<typeof useMoveFlow>
