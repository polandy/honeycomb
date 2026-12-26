import type { Ref } from 'vue'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LeftBehind } from '../api/index.ts'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Decision } from '../logic/decision.ts'
import type { FolderRun } from '../logic/end-summary.ts'
import type { DecisionFlow, SkippedPicture } from '../logic/fresh-check.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { FolderMode, Picture } from '../logic/pairing.ts'
import type { ChunkLimits, SendProgress } from '../logic/request-chunks.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { TrashBatch, TrashExpectation, TrashReport, TrashRequestFile, TrashResponseFile, UnkeptFile } from '../logic/trash-report.ts'
import type { FreshCheckResult } from '../shared/fresh-check-run.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { ToastAction } from '../shared/toast.ts'

import { computed, ref, shallowRef, toRaw } from 'vue'
import { TrashBinOffError } from '../api/index.ts'
import { rejectedPictures } from '../logic/delete-summary.ts'
import { memberIds } from '../logic/pairing.ts'
import { leftBehind, rawBatch, rawRemoval } from '../logic/raw-removal.ts'
import { sendInChunks, stoppedResults, TRASH_CHUNK_LIMITS } from '../logic/request-chunks.ts'
import { decisionChanges, followReplaced, mergeReports, permanentBatch, retryBatch, TRASH_STOPS, trashReport, trashRequest, unkeptFiles, wholePictures } from '../logic/trash-report.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { reloadAction } from '../shared/reload-action.ts'
import { useTrashRun } from './trash-run-flow.ts'
import { deletedPermanentlyText, deletedText, deleteFailedText, removedRawsText, skippedText, trashStoppedText } from './trash-text.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** The state the server checks each flow's pictures against (ADR 0040). */
const EXPECTATIONS: Readonly<Record<DecisionFlow, TrashExpectation>> = { rejects: 'rejected', raws: 'rawRemovable' }

/** The fresh pictures a delete by decision may send, and those it skips. */
export type FreshCheck = FreshCheckResult

/** What a delete sends, once the waiting sidecars are written, the pictures it skipped and the state the server checks them against. */
type Plan = () => Promise<{ readonly batch: TrashBatch, readonly skipped: readonly SkippedPicture[], readonly expect: TrashExpectation | null }>

/** The toast's words for what a delete did. */
type Done = (report: TrashReport) => string

/** The open step of a delete: the reject review, the delete summary, the *Remove RAWs* summary of a view, the warning before deleting for good or the report of failed and skipped files. */
export type DeleteDialog
	= | { readonly kind: 'review' }
		| { readonly kind: 'summary', readonly pictures: Pictures, readonly fromReview: boolean }
		| { readonly kind: 'raws', readonly pictures: Pictures }
		| { readonly kind: 'permanent', readonly files: readonly UnkeptFile[], readonly report: TrashReport, readonly skipped: readonly SkippedPicture[], readonly done: Done, readonly expect: TrashExpectation | null }
		| { readonly kind: 'report', readonly report: TrashReport, readonly skipped: readonly SkippedPicture[], readonly expect: TrashExpectation | null, readonly stopped?: StoppedRun }

/** How far a stopped run got: the photos moved of those it was to move. */
export interface StoppedRun {
	readonly moved: number
	readonly total: number
}

/** The loupe's snapshot of pictures and the shown one. */
export interface LoupeSnapshot {
	readonly pictures: Pictures
	readonly index: number
}

/** What a delete reads and changes in the cull. */
export interface DeleteFlowContext {
	readonly pictures: () => Pictures
	/** The grid's pictures under the filters, which *Remove RAWs* acts on. */
	readonly view: () => Pictures
	readonly decisionOf: (picture: Picture<ListingEntry>) => Decision
	readonly decide: (intent: DecisionIntent, chosen: Pictures) => void
	/** Writes the waiting sidecars and waits for every write in flight (XMP-003.30). */
	readonly flush: () => Promise<void>
	/** The picture with its sidecars as honeycomb last saved them since the listing (DELETE-002.17). */
	readonly current: (picture: Picture<ListingEntry>) => Picture<ListingEntry>
	/** Lists the pictures afresh and keeps those whose members are unchanged (ADR 0032, ADR 0040). */
	readonly check: (pictures: Pictures, flow: DecisionFlow) => Promise<FreshCheck>
	/** Sends one chunk; the server deletes a picture only while its rows say `expect`, a RAW only while the JPEG `left` names is there. */
	readonly trash: (pictures: readonly (readonly TrashRequestFile[])[], expect: TrashExpectation | null, left: LeftBehind | null) => Promise<TrashResponseFile[][]>
	/** Where a picture's members sit, which names the subfolders the JPEG may lie in. */
	readonly folderMode: () => FolderMode
	/** Takes the files out of the listing; returns what each affected picture became. */
	readonly removeFiles: (fileIds: ReadonlySet<number>) => ReadonlyMap<Picture<ListingEntry>, Picture<ListingEntry> | null>
	readonly loupe: Ref<LoupeSnapshot | null>
	readonly toast: (message: string, action?: ToastAction | null) => void
	/** Says a failure and keeps it until the user closes it. */
	readonly error: (message: string, action?: ToastAction | null) => void
	/** Lists the open folder set again; the failure messages offer it. */
	readonly reload?: () => void
	/** Overrides the request size and parallel requests of ADR 0029, for tests. */
	readonly chunks?: ChunkLimits | undefined
	/** Hears what each request round took out, with the state the server checked (STATS-001.20). */
	readonly onDeleted?: ((report: TrashReport, expect: TrashExpectation | null) => void) | undefined
	/** Whether an admin protects the originals, so *All photos decided* offers no review (DELETE-002.37). */
	readonly originalsProtected?: boolean
	/** The clock the run's elapsed time and time left read, in milliseconds. */
	readonly now: () => number
	/** Runs the timer of the stall note; the browser's by default. */
	readonly schedule?: Schedule | undefined
	/** The background jobs a running delete joins on *Run in background* (DELETE-002.43). */
	readonly jobs?: Pick<Jobs, 'register'> | undefined
	/** *queued* or *moving* for a picture the background delete holds (DELETE-005.26). */
	readonly queueMarkOf?: (fileIds: readonly number[]) => TrashMark | null
	/** How far the background delete got in each folder (BROWSE-003.21). */
	readonly queueFolders?: () => readonly FolderRun[]
	/** Opens Nextcloud's trash bin, which the end toast offers. */
	readonly openTrashBin: () => void
}

/** Reject review, delete summary, *Remove RAWs* and delete report (`docs/dev/plan.md` Culling workflow, Keep RAW and Remove RAWs, Q11). */
export function useDeleteFlow(context: DeleteFlowContext) {
	const dialog = shallowRef<DeleteDialog | null>(null)
	const busy = ref(false)
	const progress = shallowRef<SendProgress | null>(null)
	const runs = useTrashRun({ now: context.now, schedule: context.schedule ?? browserSchedule, jobs: context.jobs }, () => runs.requestStop())
	const rejected = computed(() => rejectedPictures(context.pictures(), context.decisionOf))
	const removable = computed(() => rawRemoval(context.view(), context.decisionOf).removed.length)
	const removal = computed(() => (dialog.value?.kind === 'raws' ? rawRemoval(dialog.value.pictures, context.decisionOf) : null))

	/** Opens the reject review, closing the loupe first; says so when nothing is rejected. */
	function review() {
		context.loupe.value = null
		if (rejected.value.length === 0) {
			context.toast(t('honeycomb', 'No rejected photos'))
		} else {
			dialog.value = { kind: 'review' }
		}
	}

	/** Opens the delete summary of the pictures, if any. */
	function summarise(pictures: Pictures, fromReview = false) {
		if (pictures.length > 0) {
			dialog.value = { kind: 'summary', pictures, fromReview }
		}
	}

	/** Opens the delete summary of the loupe's photo, else of the chosen pictures, else of the focused tile. */
	function summariseShown(chosen: Pictures, focused: () => number) {
		const open = context.loupe.value
		const shown = open === null ? context.view()[focused()] : toRaw(open.pictures[open.index])
		summarise(open === null && chosen.length > 0 ? chosen : [shown].filter((each) => each !== undefined))
	}

	/** Opens the *Remove RAWs* summary of the view, which keeps its pictures while Keep RAW changes. */
	function removeRaws() {
		dialog.value = { kind: 'raws', pictures: context.view() }
	}

	/** How many of the chosen pictures *Remove RAWs* would take. */
	function rawRemovableOf(chosen: Pictures) {
		return rawRemoval(chosen, context.decisionOf).removed.length
	}

	/** Opens the *Remove RAWs* summary of exactly the chosen pictures, if any (DELETE-003.16). */
	function removeRawsOf(chosen: Pictures) {
		if (chosen.length > 0) {
			dialog.value = { kind: 'raws', pictures: chosen }
		}
	}

	/** Toggles Keep RAW on a picture of the *Remove RAWs* summary, as an ordinary decision with its undo. */
	function toggleKeepRaw(picture: Picture<ListingEntry>) {
		context.decide({ kind: 'keepRaw' }, [picture])
	}

	/** Makes a rejected picture undecided again, as an ordinary decision with its undo. */
	function rescue(picture: Picture<ListingEntry>) {
		context.decide({ kind: 'flag', flag: 'unflagged' }, [picture])
	}

	/** The batch as it stands, with the pictures skipped and the state the server checks. */
	function planned(batch: TrashBatch, expect: TrashExpectation | null, skipped: readonly SkippedPicture[] = []): Plan {
		return async () => ({ batch, skipped, expect })
	}

	/** The batch of the pictures that pass the fresh check of the flow and those skipped; the server checks the flow's state. */
	function checked(pictures: Pictures, flow: DecisionFlow, toBatch: (passed: Pictures) => TrashBatch): Plan {
		return async () => {
			const { passed, skipped } = await context.check(pictures, flow)
			return { batch: toBatch(passed), skipped, expect: EXPECTATIONS[flow] }
		}
	}

	/** The report without the pictures the server kept because their rows changed, and the skipped pictures with them. */
	function withChanges(answered: TrashReport, skipped: readonly SkippedPicture[], expect: TrashExpectation | null) {
		const { report, changed } = decisionChanges(answered)
		const reason = expect === 'rawRemovable' ? 'notRemovable' : 'notRejected'
		return { report, skipped: [...skipped, ...changed.map((picture) => ({ picture, reason }) as const)] }
	}

	/** Takes the files that went out of the listing and the loupe. */
	function takeOut(report: TrashReport) {
		const replaced = context.removeFiles(new Set([...report.trashed, ...report.deleted].map((file) => file.entry.fileId)))
		const loupe = toRaw(context.loupe.value)
		context.loupe.value = loupe === null ? null : followReplaced(loupe.pictures, loupe.index, replaced)
		return replaced
	}

	/** Opens the report when files failed, pictures were skipped or the run stopped, and says how the delete ended: a toast, or one that stays with *Show report* after a background run. */
	function finish(report: TrashReport, skipped: readonly SkippedPicture[], done: Done, sentAny: boolean, expect: TrashExpectation | null, total: number, stoppedMoved: number | null = null) {
		const reported = report.failed.length > 0 || skipped.length > 0
		const stop = stoppedMoved === null ? undefined : { moved: stoppedMoved, total }
		dialog.value = reported ? { kind: 'report', report, skipped, expect, ...(stop === undefined ? {} : { stopped: stop }) } : null
		const background = runs.background.value
		runs.finish(stoppedMoved !== null ? 'stopped' : reported ? 'partial' : 'done', reported)
		const message = [
			...(stop === undefined ? (sentAny ? [done(report)] : []) : [trashStoppedText(stop.moved, stop.total)]),
			...(report.deleted.length > 0 ? [deletedPermanentlyText(report.deleted.length)] : []),
			...(skipped.length > 0 ? [skippedText(skipped.length)] : []),
		].join(' · ')
		const reload = skipped.length > 0 || report.failed.some(({ result }) => result === 'noAnswer') ? reloadAction(context.reload) : null
		if (background && reported) {
			context.error(message, { label: t('honeycomb', 'Show report'), run: runs.showRun })
		} else {
			context.toast(message, reload ?? (reported || report.trashed.length === 0 ? null : { label: t('honeycomb', 'Open trash bin'), run: context.openTrashBin }))
		}
	}

	/** Writes waiting sidecars, sends the planned batch in chunks and warns about files the trash bin would not keep; a resend passes them permanent (ADR 0036). */
	async function send(plan: Plan, done: Done, total: number, first: TrashReport | null = null) {
		busy.value = true
		progress.value = { done: 0, total }
		runs.start(total)
		try {
			await context.flush()
			const plannedSend = await plan()
			const { batch, expect } = plannedSend
			runs.prepared(batch)
			const permanent = new Set(first === null ? [] : unkeptFiles(first).map(({ file }) => file.entry.fileId))
			const onProgress = (count: number) => (progress.value = { done: count, total: batch.length })
			const files = new Map(batch.flat().map((file) => [file.entry.fileId, file]))
			const onAnswered = (chunk: readonly (readonly TrashRequestFile[])[], answer: readonly (readonly TrashResponseFile[])[]) => {
				const sentBatch = chunk.map((pictureFiles) => pictureFiles.map(({ fileId }) => files.get(fileId)!))
				const answeredChunk = trashReport(sentBatch, answer)
				runs.answered(sentBatch, answeredChunk, takeOut(answeredChunk))
			}
			const sent = batch.length === 0 ? { answers: [], unanswered: [], unsent: [], failure: null } : await sendInChunks(trashRequest(batch, permanent), (pictures) => context.trash(pictures, expect, expect === EXPECTATIONS.raws ? leftBehind(pictures, batch, context.folderMode()) : null), onProgress, context.chunks ?? TRASH_CHUNK_LIMITS, { answered: onAnswered, stopped: runs.stopRequested })
			if (sent.failure !== null && sent.answers.length === 0) {
				throw sent.failure.error
			}
			if (sent.failure !== null) {
				logger.error('Stopped the delete after a failed request', { error: sent.failure.error })
			}
			const { report: answered, skipped } = withChanges(trashReport(batch, sent.answers, stoppedResults(sent, TRASH_STOPS)), plannedSend.skipped, expect)
			context.onDeleted?.(answered, expect)
			const report = first === null ? answered : mergeReports(first, answered)
			const unkept = first === null ? unkeptFiles(report) : []
			if (unkept.length > 0) {
				dialog.value = { kind: 'permanent', files: unkept, report, skipped, done, expect }
				const waiting = runs.background.value
				runs.finish('partial', true)
				if (waiting) {
					context.error(t('honeycomb', 'Some files the trash bin would not keep are waiting for your decision'), { label: t('honeycomb', 'Show report'), run: runs.showRun })
				}
			} else {
				finish(report, skipped, done, batch.length > 0, expect, batch.length, sent.failure === null && sent.unsent.length > 0 && runs.stopRequested() ? answered.removed : null)
			}
		} catch (error) {
			logger.error('Could not move the files to the trash bin', { error })
			dialog.value = null
			runs.finish('failed', false)
			context.error(deleteFailedText(error), error instanceof TrashBinOffError ? null : reloadAction(context.reload))
		} finally {
			busy.value = false
			progress.value = null
		}
	}

	/** Moves every file of the summary's pictures, or the RAWs *Remove RAWs* takes, to the trash bin; a delete by decision checks them afresh first. After the warning, deletes its files for good. */
	function confirm() {
		if (busy.value) {
			return Promise.resolve()
		}
		const open = dialog.value
		if (open?.kind === 'permanent') {
			return send(planned(permanentBatch(open.report), open.expect, open.skipped), open.done, permanentBatch(open.report).length, open.report)
		}
		if (open?.kind === 'summary') {
			const plan = open.fromReview ? checked(open.pictures, 'rejects', wholePictures) : async () => ({ batch: wholePictures(open.pictures.map(context.current)), skipped: [], expect: null })
			return send(plan, (report) => deletedText(report, false), open.pictures.length)
		}
		const removed = removal.value?.removed
		return removed === undefined ? Promise.resolve() : send(checked(removed, 'raws', rawBatch), removedRawsText, removed.length)
	}

	/** Sends the failed and skipped files of the report again. */
	function retry() {
		const open = dialog.value
		if (open?.kind !== 'report' || open.report.failed.length === 0 || busy.value) {
			return Promise.resolve()
		}
		const batch = retryBatch(open.report)
		return send(planned(batch, open.expect), (report) => deletedText(report, true), batch.length)
	}

	/** Closes the report and reloads the folder, the way on after a request that did not answer. */
	function reload() {
		runs.clear()
		dialog.value = null
		context.reload?.()
	}

	/** Closes the open step; the warning before deleting for good goes on to the report and the toast, nothing more sent. */
	function close() {
		const open = dialog.value
		if (runs.going.value) {
			runs.keepWorking()
		} else if (open?.kind === 'permanent') {
			finish(open.report, open.skipped, open.done, true, open.expect, 0)
		} else {
			runs.clear()
			dialog.value = null
		}
	}

	/** Says the loupe left nothing undecided, and offers the reject review unless the originals are protected. */
	function allDecided() {
		context.toast(t('honeycomb', 'All photos decided'), rejected.value.length > 0 && context.originalsProtected !== true ? { label: t('honeycomb', 'Review rejects'), run: review } : null)
	}

	return {
		dialog,
		/** The open step the screen shows: none while a run is in the background. */
		shownDialog: computed(() => (runs.background.value ? null : dialog.value)),
		busy,
		progress,
		run: runs.run,
		stalled: runs.stalled,
		/** Whether the run view shows. */
		visible: runs.visible,
		markOf: (picture: Picture<SourceEntry>) => runs.markOf(picture) ?? context.queueMarkOf?.(memberIds(picture)) ?? null,
		/** How far the background delete got in each folder, none without one. */
		queueFolders: (): readonly FolderRun[] => context.queueFolders?.() ?? [],
		stop: runs.requestStop,
		keepWorking: runs.keepWorking,
		showRun: runs.showRun,
		rejected,
		rawRemovable: removable,
		rawRemoval: removal,
		review,
		summarise,
		summariseShown,
		continueToSummary: () => summarise(rejected.value, true),
		backToReview: () => {
			dialog.value = { kind: 'review' }
		},
		close,
		removeRaws,
		removeRawsOf,
		rawRemovableOf,
		toggleKeepRaw,
		rescue,
		confirm,
		retry,
		reload,
		allDecided,
	}
}

/** The delete flow a screen opens and its dialogs show. */
export type DeleteFlow = ReturnType<typeof useDeleteFlow>
