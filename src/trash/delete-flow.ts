// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Decision } from '../logic/decision.ts'
import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { PictureFile } from '../logic/delete-summary.ts'
import type { FolderRun } from '../logic/end-summary.ts'
import type { DecisionFlow, SkippedPicture } from '../logic/fresh-check.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { FolderMode, Picture } from '../logic/pairing.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { TrashResponseFile } from '../logic/trash-report.ts'
import type { FreshCheckResult } from '../shared/fresh-check-run.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { PlannedDelete } from './delete-start.ts'

import { computed, shallowRef, toRaw } from 'vue'
import { isRejected } from '../logic/decision.ts'
import { filesOf, rejectedPictures } from '../logic/delete-summary.ts'
import { SKIP_REASON } from '../logic/fresh-check.ts'
import { fileNames, queuedCullRaw, queuedWhole } from '../logic/grid-delete.ts'
import { memberIds } from '../logic/pairing.ts'
import { rawRemoval } from '../logic/raw-removal.ts'
import { DELETED, followReplaced, MOVED_RESULTS } from '../logic/trash-report.ts'
import { t } from '../shared/l10n.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** The fresh pictures a delete by decision may send, and those it skips. */
export type FreshCheck = FreshCheckResult

/** What a delete takes: the rejects of the review, the photos the user chose, or the RAWs of pairs. */
export const DELETE_KIND = { rejects: 'rejects', chosen: 'chosenPhotos', raws: 'raws' } as const satisfies Record<string, DecisionFlow | 'chosenPhotos'>

/** One of the kinds of `DELETE_KIND`. */
export type DeleteKind = typeof DELETE_KIND[keyof typeof DELETE_KIND]

/** A file a delete took out of the cull, and whether for good. */
export interface DeletedFile {
	readonly file: PictureFile
	readonly permanent: boolean
}

/** The open step of a delete: the reject review, the delete summary, or the *Remove RAWs* summary of a view; once confirmed the job strip shows the run. */
export type DeleteDialog =
	| { readonly kind: 'review' }
	| { readonly kind: 'summary', readonly pictures: Pictures, readonly fromReview: boolean }
	| { readonly kind: 'raws', readonly pictures: Pictures }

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
	/** Shows the run at once and hands the photos `plan` passes to the server's delete run (DELETE-002.49). */
	readonly start: (shown: readonly QueuedPicture[], plan: () => Promise<PlannedDelete>) => Promise<void>
	/** Where a picture's members sit, which names the subfolders the JPEG may lie in. */
	readonly folderMode: () => FolderMode
	/** Takes the files out of the listing; returns what each affected picture became. */
	readonly removeFiles: (fileIds: ReadonlySet<number>) => ReadonlyMap<Picture<ListingEntry>, Picture<ListingEntry> | null>
	readonly loupe: Ref<LoupeSnapshot | null>
	readonly toast: (message: string, action?: ToastAction | null) => void
	/** Lists the open folder set again, to show restored files. */
	readonly reload: () => void
	/** Hears what the ended run took out of the cull, by what the user confirmed (STATS-001.20). */
	readonly onDeleted?: ((files: readonly DeletedFile[], kind: DeleteKind) => void) | undefined
	/** Whether an admin protects the originals, so *All photos decided* offers no review (DELETE-002.37). */
	readonly originalsProtected?: boolean
	/** The mark of a picture the background delete holds or could not move (DELETE-005.26, DELETE-002.42). */
	readonly queueMarkOf?: (fileIds: readonly number[]) => TrashMark | null
	/** How far the background delete got in each folder (BROWSE-003.21). */
	readonly queueFolders?: () => readonly FolderRun[]
}

/** Reject review, delete summary, *Remove RAWs* and the hand-over to the delete run (`docs/dev/plan.md` Culling workflow, Keep RAW and Remove RAWs, Q11). */
export function useDeleteFlow(context: DeleteFlowContext) {
	const dialog = shallowRef<DeleteDialog | null>(null)
	/** What the user confirmed here, by file id. */
	const confirmed = new Map<number, DeleteKind>()
	let deleted: { readonly file: DeletedFile, readonly kind: DeleteKind }[] = []
	/** The files this cull lost to deletes, which a restore brings back into the open folders. */
	const taken = new Set<number>()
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

	/** The picture as the run takes it for this kind of delete. */
	function queuedAs(kind: DeleteKind, picture: Picture<ListingEntry>): QueuedPicture | null {
		return kind === DELETE_KIND.raws ? queuedCullRaw(picture, context.folderMode()) : queuedWhole(picture, kind === DELETE_KIND.chosen ? context.decisionOf(picture).flag : undefined)
	}

	/** Whether the cull still says of the picture what the delete was confirmed for. */
	function stillMeant(kind: DeleteKind, picture: Picture<ListingEntry>, flagBefore: Decision['flag'] | undefined): boolean {
		const decision = context.decisionOf(picture)
		switch (kind) {
			case DELETE_KIND.rejects:
				return isRejected(decision)
			case DELETE_KIND.raws:
				return !decision.keepRaw && !isRejected(decision)
			case DELETE_KIND.chosen:
				return decision.flag === flagBefore || isRejected(decision)
		}
	}

	/** Writes what waits, checks the photos afresh when they go by decision, and leaves out those decided anew since the confirm, which found `flags`. */
	async function plan(pictures: Pictures, kind: DeleteKind, flags: readonly Decision['flag'][]): Promise<PlannedDelete> {
		await context.flush()
		const checked: FreshCheck = kind === DELETE_KIND.chosen
			? { passed: pictures.filter((picture, index) => stillMeant(kind, picture, flags[index])).map(context.current), skipped: pictures.filter((picture, index) => !stillMeant(kind, picture, flags[index])).map((picture) => ({ picture, reason: SKIP_REASON.decided })) }
			: await context.check(pictures, kind)
		const passed = kind === DELETE_KIND.chosen ? checked.passed : checked.passed.filter((picture) => stillMeant(kind, picture, undefined))
		const undone = checked.passed.filter((picture) => !passed.includes(picture)).map((picture): SkippedPicture => ({ picture, reason: kind === DELETE_KIND.raws ? SKIP_REASON.notRemovable : SKIP_REASON.notRejected }))
		const queued = passed.flatMap((picture) => queuedAs(kind, picture) ?? [])
		queued.forEach(({ files }) => files.forEach(({ fileId }) => confirmed.set(fileId, kind)))
		return {
			pictures: queued,
			names: fileNames([...pictures, ...passed]),
			skipped: [...checked.skipped, ...undone].flatMap(({ picture, reason }) => {
				const each = queuedAs(kind, picture)
				return each === null ? [] : [{ picture: each, reason }]
			}),
		}
	}

	/** Confirms the open summary: its dialog closes in the same frame and the photos join the delete run (DELETE-002.13, .49). */
	async function confirm(): Promise<void> {
		const open = dialog.value
		const removed = removal.value?.removed
		if (open === null || open.kind === 'review') {
			return
		}
		const kind: DeleteKind = open.kind === 'raws' ? DELETE_KIND.raws : open.fromReview ? DELETE_KIND.rejects : DELETE_KIND.chosen
		const pictures = open.kind === 'raws' ? removed ?? [] : open.pictures
		if (pictures.length === 0) {
			return
		}
		dialog.value = null
		// Read now: the check may wait for an earlier delete, or run again on *Try again*.
		const flags = pictures.map((picture) => context.decisionOf(picture).flag)
		await context.start(pictures.flatMap((picture) => queuedAs(kind, picture) ?? []), () => plan(pictures, kind, flags))
	}

	/** Takes the files an answer moved out of the listing and the loupe, which follows (DELETE-002.8, .42). */
	function takeOut(files: readonly TrashResponseFile[]) {
		const permanent = new Map(files.filter(({ result }) => MOVED_RESULTS.has(result)).map(({ fileId, result }) => [fileId, result === DELETED]))
		for (const file of context.pictures().flatMap(filesOf)) {
			const kind = confirmed.get(file.entry.fileId)
			if (kind !== undefined && permanent.has(file.entry.fileId)) {
				deleted.push({ file: { file, permanent: permanent.get(file.entry.fileId)! }, kind })
				taken.add(file.entry.fileId)
			}
		}
		const replaced = context.removeFiles(new Set(files.map(({ fileId }) => fileId)))
		const loupe = toRaw(context.loupe.value)
		if (loupe !== null && replaced.size > 0) {
			context.loupe.value = followReplaced(loupe.pictures, loupe.index, replaced)
		}
	}

	/** Tells what the ended run took out of the cull, once per kind of delete. */
	function ended() {
		const files = deleted
		deleted = []
		for (const kind of new Set(files.map((each) => each.kind))) {
			context.onDeleted?.(files.filter((each) => each.kind === kind).map(({ file }) => file), kind)
		}
	}

	/** Lists the open folders again when a restore brought back files they lost. */
	function restored(fileIds: ReadonlySet<number>) {
		const back = [...fileIds].filter((fileId) => taken.delete(fileId))
		if (back.length > 0) {
			context.reload()
		}
	}

	/** Closes the open step; nothing was sent. */
	function close() {
		dialog.value = null
	}

	/** Says the loupe left nothing undecided, and offers the reject review unless the originals are protected. */
	function allDecided() {
		context.toast(t('honeycomb', 'All photos decided'), rejected.value.length > 0 && context.originalsProtected !== true ? { label: t('honeycomb', 'Review rejects'), run: review } : null)
	}

	return {
		dialog,
		markOf: (picture: Picture<SourceEntry>): TrashMark | null => context.queueMarkOf?.(memberIds(picture)) ?? null,
		/** How far the background delete got in each folder, none without one. */
		queueFolders: (): readonly FolderRun[] => context.queueFolders?.() ?? [],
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
		takeOut,
		ended,
		restored,
		allDecided,
	}
}

/** The delete flow a screen opens and its dialogs show. */
export type DeleteFlow = ReturnType<typeof useDeleteFlow>
