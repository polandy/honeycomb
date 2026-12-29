import type { Folder } from '../api/index.ts'
import type { Listing } from '../logic/cull.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { OnPageHide } from '../shared/page-hide.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { ScopeStart } from './folder-menu.ts'
import type { MoveRunDeps } from './move-run.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RunAsk } from './scan-break.ts'
import type { ScanApi } from './scan-run.ts'
import type { Candidate, FolderChanges, ScanPlace, TrashAnswer, TrashRequestPair } from './selection-folders-api.ts'
import type { StepRun } from './tag-actions.ts'
import type { TagTarget } from './tag-plan.ts'
import type { TagRunApi } from './tag-run.ts'
import type { FolderNames } from './taken-names.ts'
import type { Step1Facts, TrashPair } from './trash-plan.ts'
import type { MovePhoto } from './trip-move-plan.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, onScopeDispose, readonly, ref, watch } from 'vue'
import { errorCodeOf } from '../api/core.ts'
import { movePictures } from '../api/files.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../logic/pairing.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { CHUNK_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { JOB_STATUS } from '../shared/feedback.ts'
import { logger } from '../shared/logger.ts'
import { onBrowserPageShow } from '../shared/page-hide.ts'
import { SCOPE_START, useSelectionFolderMenu } from './folder-menu.ts'
import { useSelectionMove } from './move-run.ts'
import { usePairViewer } from './pair-viewer.ts'
import { useSelectionFolderScan } from './scan-run.ts'
import { currentScan, dismissScan, emptyFolders, folderCandidate, latestScan, listCandidates, pairPhotos, pauseScan, readAheadPlace, resumeScan, runScan, saveFolder, savePairFlags, startScan, stopScan, trashCopies, trashFolder } from './selection-folders-api.ts'
import { folderNotEmptyText, folderTrashedText, folderTrashFailedText, moveEndText, moveFailedText, moveReasonText, tryMoveAgainText, undoFailedText, undoneText, undoText } from './selection-folders-move-text.ts'
import { askFailedText } from './selection-folders-scan-text.ts'
import { retryNotStartedText, scanDuringTagRunText, tagAskFailedText, tagBrokenText, tagDuringScanText } from './selection-folders-tag-run-text.ts'
import { keptReasonText, openTrashBinText, reloadFolderText, scanAgainText, tagEndText, tagFailedText, trashEndText, trashFailedText, trashUnansweredText, untagFailedText } from './selection-folders-text.ts'
import { STEP_RUN } from './tag-actions.ts'
import { removablePhotos } from './tag-log.ts'
import { isPairable } from './tag-pictures.ts'
import { currentTagRun, dismissTagRun, latestTagRun, pauseTagRun, removeTagRun, resumeTagRun, retryTagRun, runTagRun, SCAN_ON, startTagRun, stopTagRun, TAG_RUN_ON } from './tag-run-api.ts'
import { useTagRun } from './tag-run.ts'
import { useCopyTrash } from './trash-run.ts'
import { withFreshEtags } from './trip-move-plan.ts'

export { default as SelectionFoldersView } from './components/SelectionFoldersView.vue'

/** Every server call of the module. */
export interface SelectionFoldersApi extends ScanApi {
	readonly candidates: () => Promise<Candidate[]>
	readonly folder: (path: string) => Promise<Candidate>
	readonly readAhead: () => Promise<ScanPlace | null>
	readonly photos: (fileIds: readonly number[]) => Promise<ListingEntry[]>
	readonly savePair: (copyId: number, flags: { excluded?: boolean, notACopy?: boolean }) => Promise<void>
	readonly saveFolder: (folderId: number, changes: FolderChanges) => Promise<void>
	readonly tags: TagRunApi
	readonly trash: (pairs: readonly TrashRequestPair[]) => Promise<TrashAnswer>
	readonly move: MoveRunDeps['api']['move']
	readonly trashFolder: (folderId: number) => Promise<void>
	readonly emptyFolders: () => Promise<number[]>
}

/** What the tag, trash and move steps take from the app shell: the folder listing, the toasts, the trash bin and the admin's switch (SELFOLDERS-004, 005). */
export interface TaggingSeams {
	readonly list: (path: string, pairing: PairingSettings) => Promise<Listing>
	readonly pairing: () => PairingSettings
	readonly toast: { readonly show: (text: string, action?: ToastAction | null) => void, readonly showError: (text: string, action?: ToastAction | null, details?: readonly string[]) => void }
	readonly openTrashBin?: () => void
	readonly originalsProtected?: () => boolean
	/** The page's showing again, which looks at the scan and the tag run another device may have dismissed or started. */
	readonly onShown?: OnPageHide
}

const APP_ELEMENT = 'honeycomb'
const TRASH_BIN = '/apps/files/trashbin'
/** The app element says whether the admin protects the originals (ADR 0079). */
const pageProtectsOriginals = () => document.getElementById(APP_ELEMENT)?.dataset.protectOriginals === 'true'
const openTrashBinPage = () => window.location.assign(generateUrl(TRASH_BIN))
/** Runs `run` after `ms`; answers how to cancel it. */
function schedule(run: () => void, ms: number): () => void {
	const timer = setTimeout(run, ms)
	return () => clearTimeout(timer)
}
/** One trash request, aborted when it has no answer in time (ADR 0029). */
const timedTrash = (pairs: readonly TrashRequestPair[]) => withTimeout((signal) => trashCopies(pairs, signal), CHUNK_TIMEOUT_MS, schedule)

const UNAVAILABLE = () => Promise.reject(new Error('The steps are not wired to the app shell.'))
/** The steps' seams where the shell gives none: no folder is listed. */
const NO_SEAMS: TaggingSeams = { list: UNAVAILABLE, pairing: () => DEFAULT_PAIRING_SETTINGS, toast: { show: () => {}, showError: () => {} } }

const wait = waitSeconds(schedule)
/** The server calls of the tag run in production. */
const TAGS_API: TagRunApi = { start: startTagRun, remove: removeTagRun, retry: retryTagRun, run: runTagRun, pause: pauseTagRun, resume: resumeTagRun, stop: stopTagRun, current: currentTagRun, dismiss: dismissTagRun, latest: latestTagRun, wait }

/** The module's server calls in production. */
export const SELECTION_FOLDERS_API: SelectionFoldersApi = { start: startScan, run: runScan, pause: pauseScan, resume: resumeScan, stop: stopScan, current: currentScan, dismiss: dismissScan, wait, latest: latestScan, candidates: listCandidates, folder: folderCandidate, readAhead: readAheadPlace, photos: pairPhotos, savePair: savePairFlags, saveFolder, tags: TAGS_API, trash: timedTrash, move: movePictures, trashFolder, emptyFolders }

/** The module's one registration point in the app shell: its jobs, its page and whether it is shown (SELFOLDERS-001, ADR 0104). */
export function useSelectionFolders(jobs: Jobs, listFolders: (path: string) => Promise<Folder[]>, api: SelectionFoldersApi = SELECTION_FOLDERS_API, seams: TaggingSeams | null = null) {
	const shown = ref(false)
	const tagSeams = seams ?? NO_SEAMS
	const logScanError = (error: unknown) => logger.error('The selection-folder scan failed.', { error })
	const logTagError = (error: unknown) => logger.error('The selection-folder tag run failed.', { error })
	/** The step the user started last, whose end the footer keeps showing (SELFOLDERS-004.14). */
	const lastRun = ref<StepRun | null>(null)
	/** Tells why the other run keeps a start or *Resume* back, and shows that run; false for any other error (SELFOLDERS-004.18). */
	function keptBack(error: unknown): boolean {
		const code = errorCodeOf(error)
		if (code !== SCAN_ON && code !== TAG_RUN_ON) {
			return false
		}
		tagSeams.toast.showError(code === SCAN_ON ? tagDuringScanText() : scanDuringTagRunText())
		showOther(code === SCAN_ON ? STEP_RUN.SCAN : STEP_RUN.TAG)
		return true
	}
	/** Shows the run that keeps the user's action back, whichever device started it (SELFOLDERS-004.18). */
	function showOther(kind: StepRun): void {
		lastRun.value = kind
		look()
	}
	/** Tells that an ask did not get through, or why the server refused it. */
	const unsent = (text: (ask: RunAsk) => string) => (ask: RunAsk, error: unknown) => {
		if (!keptBack(error)) {
			tagSeams.toast.showError(text(ask))
		}
	}
	const scan = useSelectionFolderScan(api, logScanError, unsent(askFailedText), keptBack)
	jobs.register(scan.job)
	const tagging = useTagRun(api.tags, {
		error: logTagError,
		ended: announce,
		found: () => (lastRun.value ??= STEP_RUN.TAG),
		refused: keptBack,
		notRetried: (error) => {
			if (!keptBack(error)) {
				tagSeams.toast.showError(retryNotStartedText())
			}
		},
		unsent: unsent(tagAskFailedText),
	})
	jobs.register(tagging.job)
	/** Shows the runs the server has, whichever device started them. */
	function look() {
		scan.attach().catch(logScanError)
		tagging.attach().catch(logTagError)
	}
	look()
	onScopeDispose((tagSeams.onShown ?? onBrowserPageShow)(look), true)
	const trashing = useCopyTrash({ api: { trash: api.trash } }, (error: unknown) => logger.error('The selection-folder trash step failed.', { error }))
	jobs.register(trashing.job)
	const moving = useSelectionMove({ api: { move: api.move } }, (error: unknown) => logger.error('The selection-folder move job failed.', { error }))
	jobs.register(moving.job)
	/** What step 2 asks of step 1 besides the log. */
	const facts = computed((): Step1Facts => ({ failed: new Set(tagging.failedIds.value), unreached: tagging.unreached.value, checkable: (path) => isPairable(path, tagSeams.pairing()) }))
	const emptyIds = ref<ReadonlySet<number>>(new Set())
	let lastPhotos: readonly MovePhoto[] = []
	const originalsProtected = tagSeams.originalsProtected ?? pageProtectsOriginals
	const openTrashBin = tagSeams.openTrashBin ?? openTrashBinPage

	/** Tells the user how a tag run ended: a toast, an error one that stays unless it went well. */
	function announce() {
		// A run the page found going was not started here, and its end must stay in the footer too.
		lastRun.value = STEP_RUN.TAG
		const report = tagging.report.value
		const mode = tagging.mode.value
		if (tagging.broken.value !== null) {
			tagSeams.toast.showError(tagBrokenText(tagging.broken.value, mode, tagging.place.value?.done ?? 0, tagging.place.value?.total ?? 0))
			return
		}
		if (tagging.status.value === 'failed' || report === null) {
			tagSeams.toast.showError(mode === 'tag' ? tagFailedText() : untagFailedText())
			return
		}
		const end = tagging.status.value === 'partial' || tagging.status.value === 'stopped' ? tagging.status.value : 'done'
		const text = tagEndText(mode, end, report.done, tagging.place.value?.total ?? 0, report.failed.length)
		if (end === 'partial') {
			tagSeams.toast.showError(text)
		} else {
			tagSeams.toast.show(text)
		}
	}
	const logReadError = (error: unknown) => logger.error('Could not read the last selection-folder scan.', { error })
	/** Scans the folders of the last scan again, as part of another step; answers false when a tag run kept it back. */
	const rescan = () => scan.start(scan.latest.value?.folders.map((folder) => folder.folderId) ?? [])
	/** Starts the scan the user asked for. */
	async function beginScan(run: () => Promise<unknown>): Promise<void> {
		lastRun.value = STEP_RUN.SCAN
		await run()
	}
	/** *Scan again* over the folders of the last scan. */
	const scanAgain = () => {
		beginScan(rescan).catch(logScanError)
	}
	/** Reads which scanned folders hold nothing, hidden files included (SELFOLDERS-006.7). */
	function readEmpty(): Promise<void> {
		return api.emptyFolders().then((ids) => {
			emptyIds.value = new Set(ids)
		}).catch((error: unknown) => logger.error('Could not read the empty selection folders.', { error }))
	}
	watch(scan.status, (now) => {
		if (shown.value && (now === 'done' || now === 'stopped')) {
			readEmpty().catch(logReadError)
		}
	})
	/** Reads the last scan again, e.g. after step 2 or without an answer in time. */
	async function reload(): Promise<void> {
		await scan.reload().catch(logReadError)
		await readEmpty()
	}

	/** Tells the user how step 2 ended (SELFOLDERS-005 *Ends*): no Undo, the way back is the trash bin. */
	function announceTrash() {
		const report = trashing.report.value
		const status = trashing.status.value
		if (trashing.unanswered.value) {
			tagSeams.toast.showError(trashUnansweredText(), { label: reloadFolderText(), run: () => {
				reload().catch(logReadError)
			} })
			return
		}
		if (status === 'failed' || report === null || (status !== 'done' && status !== 'partial' && status !== 'stopped')) {
			tagSeams.toast.showError(trashFailedText())
			return
		}
		const text = trashEndText(status, report.moved, report.total, report.freed, report.kept.map((kept) => kept.reason))
		if (status === 'partial') {
			tagSeams.toast.showError(text, { label: scanAgainText(), run: scanAgain }, report.kept.map((kept) => `${kept.path}: ${keptReasonText(kept.reason)}`))
		} else {
			tagSeams.toast.show(text, report.moved > 0 ? { label: openTrashBinText(), run: openTrashBin } : null)
		}
	}
	const logMoveError = (error: unknown) => logger.error('The selection-folder move step failed.', { error })
	/** *Undo* of the last move: puts the photos back, then scans again. */
	async function undoLastMove() {
		const undone = await moving.undo()
		if (undone.moved === 0 && undone.failed > 0) {
			tagSeams.toast.showError(undoFailedText())
		} else if (undone.failed > 0) {
			tagSeams.toast.showError(undoneText(undone.moved, undone.failed))
		} else {
			tagSeams.toast.show(undoneText(undone.moved, 0))
		}
		if (undone.moved > 0) {
			scanAgain()
		}
	}
	/** Tells the user how step 3 ended (SELFOLDERS-006 *The run*); `retry` sends the photos that stayed again. */
	function announceMove(retry: (photos: readonly MovePhoto[]) => void): void {
		const report = moving.report.value
		const status = moving.status.value
		if (moving.unanswered.value) {
			tagSeams.toast.showError(trashUnansweredText(), { label: reloadFolderText(), run: scanAgain })
			return
		}
		if (status === 'failed' || report === null || (status !== 'done' && status !== 'partial' && status !== 'stopped')) {
			tagSeams.toast.showError(moveFailedText())
			return
		}
		const text = moveEndText(status, report.moved, report.total)
		if (status === 'partial') {
			tagSeams.toast.showError(text, { label: tryMoveAgainText(), run: () => retry(photosKept()) }, report.kept.map((kept) => `${kept.path}: ${moveReasonText(kept.reason)}`))
		} else {
			tagSeams.toast.show(text, status === 'done' && report.moved > 0
				? { label: undoText(), run: () => {
						undoLastMove().catch(logMoveError)
					} }
				: null)
		}
	}
	/** Step 3: scans again for the etags step 1 changed, moves the photos, then scans again so the scan no longer lists them (SELFOLDERS-006). */
	async function movePhotos(photos: readonly MovePhoto[]) {
		lastRun.value = STEP_RUN.MOVE
		if (!await rescan()) {
			return
		}
		if (scan.status.value === JOB_STATUS.STOPPED) {
			lastRun.value = STEP_RUN.SCAN
			return
		}
		lastPhotos = withFreshEtags(photos, scan.latest.value?.copies ?? [])
		await moving.start(lastPhotos)
		announceMove((again) => {
			movePhotos(again).catch(logMoveError)
		})
		if ((moving.report.value?.undo.length ?? 0) > 0) {
			await rescan()
		}
	}
	/** The photos of the last move that stayed. */
	function photosKept(): readonly MovePhoto[] {
		const kept = new Set(moving.report.value?.kept.map((photo) => photo.leadId))
		return lastPhotos.filter((photo) => kept.has(photo.leadId))
	}
	/** How the page opens from a folder menu; null once a scan starts or the page closes (SELFOLDERS-001.13). */
	const scopeStart = ref<ScopeStart | null>(null)
	/** The folder the hand-off from Duplicates opens (SELFOLDERS-001.14). */
	const focusId = ref<number | null>(null)
	/** Hand-offs still reading which way they go, so the page is not settled (SELFOLDERS-001.14). */
	const handOffs = ref(0)
	const viewer = usePairViewer({ photos: api.photos, pairing: tagSeams.pairing, showError: (text) => tagSeams.toast.showError(text), log: (error) => logger.error('The pair could not be opened.', { error }) })
	const close = () => {
		viewer.close()
		shown.value = false
		scopeStart.value = null
	}
	/** Shows the page and reads the last scan, a running one too, and the run log; answers once the scan is read. */
	function show(): Promise<void> {
		shown.value = true
		tagging.readLog().catch(logTagError)
		return reload()
	}
	/** Opens the page on a folder: its detail when the latest scan lists it, else the scope screen with only it ticked (SELFOLDERS-001.14). */
	async function focusOn(folder: { folderId: number, path: string }): Promise<void> {
		scopeStart.value = null
		focusId.value = null
		handOffs.value++
		try {
			await show()
		} finally {
			handOffs.value--
		}
		const listed = scan.latest.value?.folders.some((each) => each.folderId === folder.folderId && each.scanned && each.included) ?? false
		if (listed) {
			focusId.value = folder.folderId
		} else {
			scopeStart.value = { path: `/${folder.path}`, mode: SCOPE_START.ONLY }
		}
	}
	const module = {
		api,
		viewer,
		scan,
		tagging,
		trashing,
		moving,
		emptyIds,
		shown,
		originalsProtected,
		lastRun: readonly(lastRun),
		facts,
		/** Scans the folders the user chose. */
		scanFolders: (folderIds: readonly number[]) => beginScan(() => scan.start(folderIds)),
		/** Goes on with a paused scan or one a reload left. */
		resumeScan: () => beginScan(scan.resume),
		scanAgain,
		reload,
		/** Step 2: moves the verified copies to the trash bin, then reads the scan and the log again (SELFOLDERS-005). */
		async trash(pairs: readonly TrashPair[]) {
			lastRun.value = STEP_RUN.TRASH
			await trashing.start(pairs)
			announceTrash()
			await Promise.all([reload(), tagging.readLog()])
		},
		move: movePhotos,
		/** The paths of the photos and sidecars in a folder, for the names a move meets there (SELFOLDERS-006.14). */
		async listNames(folder: string): Promise<FolderNames> {
			const { entries, truncated } = await tagSeams.list(folder, tagSeams.pairing())
			return { names: entries.map((entry) => entry.path), complete: !truncated }
		},
		/** Sends the photos of the last move that stayed again. */
		retryMove: () => movePhotos(photosKept()),
		undoMove: undoLastMove,
		/** *Remove empty folder…*: moves the empty folder to the trash bin, then reads the folders again (SELFOLDERS-006.8). */
		async removeFolder(folderId: number) {
			try {
				await api.trashFolder(folderId)
				tagSeams.toast.show(folderTrashedText(), { label: openTrashBinText(), run: openTrashBin })
			} catch (error) {
				logger.error('The selection folder could not be moved to the trash bin.', { error })
				tagSeams.toast.showError(errorCodeOf(error) === 'notEmpty' ? folderNotEmptyText() : folderTrashFailedText())
			}
			await reload()
		},
		/** Step 1: tags the targets in a new run over the folders. */
		async tag(targets: readonly TagTarget[], folderIds: readonly number[]) {
			lastRun.value = STEP_RUN.TAG
			await tagging.start(targets, folderIds)
		},
		/** Shows the tag run that kept a changed trip or kind back. */
		showTagRun: () => showOther(STEP_RUN.TAG),
		/** Tries the files of the last run that failed again. */
		retryTags: tagging.retryFailed,
		/** *Remove these tags*: takes the logged tags of every run off for the ticked folders (SELFOLDERS-004.7). */
		async untag() {
			const ticked = (scan.latest.value?.folders ?? []).filter((folder) => folder.included).map((folder) => folder.folderId)
			const photos = removablePhotos(tagging.run.value, new Set(ticked))
			if (photos === 0) {
				return
			}
			lastRun.value = STEP_RUN.TAG
			await tagging.remove(ticked, photos)
		},
		/** Shows the page and reads the last scan. */
		open() {
			show().catch(logReadError)
		},
		/** *Open in Selection folders* from Duplicates: the folder's detail when the latest scan lists it, else the scope screen with only it ticked (SELFOLDERS-001.14). */
		openFolder(folder: { folderId: number, path: string }): void {
			focusOn(folder).catch(logReadError)
		},
		/** Whether a hand-off has not yet said what it opens. */
		handingOff: computed(() => handOffs.value > 0),
		/** The folder whose detail the page opens once, read-only for the page. */
		focusId: readonly(focusId),
		/** Forgets the folder to open once the page opened it. */
		clearFocus: () => void (focusId.value = null),
		/** Closes the page; a running scan goes on. */
		close,
		/** How the page opens from a folder menu, read-only for the page. */
		scopeStart: readonly(scopeStart),
		/** Forgets the folder menu's start once a scan starts. */
		clearStart: () => void (scopeStart.value = null),
	}
	/** The *Organise* entry of a folder's ⋯ menu on *Folders*: opens the page on the scope screen for that folder (SELFOLDERS-001.13). */
	const folderMenu = useSelectionFolderMenu(api.candidates, (start) => {
		scopeStart.value = start
		module.open()
	})
	/** The props and the back handler of `SelectionFoldersView`, bound in one `v-bind`. */
	return { ...module, folderMenu, view: { module, listFolders, onBack: close } }
}

/** The module as the app shell holds it. */
export type SelectionFolders = Omit<ReturnType<typeof useSelectionFolders>, 'view' | 'folderMenu'>
