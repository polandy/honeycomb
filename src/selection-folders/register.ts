import type { Folder } from '../api/index.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { ToastAction } from '../shared/toast.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanApi } from './scan-run.ts'
import type { Candidate, TagRun, TrashAnswer, TrashRequestPair } from './selection-folders-api.ts'
import type { ListFolderEntries } from './tag-pictures.ts'
import type { TagTarget } from './tag-plan.ts'
import type { TagRunApi } from './tag-run.ts'
import type { TrashPair } from './trash-plan.ts'

import { generateUrl } from '@nextcloud/router'
import { ref } from 'vue'
import { DEFAULT_PAIRING_SETTINGS } from '../logic/pairing.ts'
import { CHUNK_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { logger } from '../shared/logger.ts'
import { useSelectionFolderScan } from './scan-run.ts'
import { folderCandidate, latestScan, latestTagRun, listCandidates, logTagRun, removedTagRun, runScan, saveFolder, savePairFlags, startScan, startTagRun, stopScan, trashCopies } from './selection-folders-api.ts'
import { keptReasonText, openTrashBinText, reloadFolderText, scanAgainText, tagEndText, tagFailedText, trashEndText, trashFailedText, trashUnansweredText, untagFailedText } from './selection-folders-text.ts'
import { pictureResolver } from './tag-pictures.ts'
import { memberPaths, removalTargets } from './tag-plan.ts'
import { useTagRun } from './tag-run.ts'
import { useCopyTrash } from './trash-run.ts'

export { default as SelectionFoldersView } from './components/SelectionFoldersView.vue'

/** Every server call of the module. */
export interface SelectionFoldersApi extends ScanApi {
	readonly candidates: () => Promise<Candidate[]>
	readonly folder: (path: string) => Promise<Candidate>
	readonly savePair: (copyId: number, flags: { excluded?: boolean, notACopy?: boolean }) => Promise<void>
	readonly saveFolder: (folderId: number, changes: { included?: boolean, trip?: string }) => Promise<void>
	readonly startTagRun: TagRunApi['start']
	readonly logTagRun: TagRunApi['log']
	readonly removedTagRun: TagRunApi['removed']
	readonly latestTagRun: () => Promise<TagRun | null>
	readonly trash: (pairs: readonly TrashRequestPair[]) => Promise<TrashAnswer>
}

/** What the tag and trash steps take from the app shell: the sidecar writer, the folder listing, the toasts, the trash bin and the admin's switch (SELFOLDERS-004, 005). */
export interface TaggingSeams {
	readonly sidecars: Pick<SidecarWrites, 'read' | 'writeTags'>
	readonly list: ListFolderEntries
	readonly pairing: () => PairingSettings
	readonly writable: (picture: Picture<ListingEntry>) => boolean
	readonly toast: { readonly show: (text: string, action?: ToastAction | null) => void, readonly showError: (text: string, action?: ToastAction | null, details?: readonly string[]) => void }
	readonly openTrashBin?: () => void
	readonly originalsProtected?: () => boolean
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

const UNAVAILABLE = () => Promise.reject(new Error('The tag step is not wired to the app shell.'))
/** The tag step's seams where the shell gives none: every write fails. */
const NO_SEAMS: TaggingSeams = { sidecars: { read: UNAVAILABLE, writeTags: UNAVAILABLE }, list: UNAVAILABLE, pairing: () => DEFAULT_PAIRING_SETTINGS, writable: () => false, toast: { show: () => {}, showError: () => {} } }

const SERVER_API: SelectionFoldersApi = { start: startScan, run: runScan, stop: stopScan, latest: latestScan, candidates: listCandidates, folder: folderCandidate, savePair: savePairFlags, saveFolder, startTagRun, logTagRun, removedTagRun, latestTagRun, trash: timedTrash }

/** The module's one registration point in the app shell: its scan job, its page and whether it is shown (SELFOLDERS-001, ADR 0104). */
export function useSelectionFolders(jobs: Jobs, listFolders: (path: string) => Promise<Folder[]>, api: SelectionFoldersApi = SERVER_API, seams: TaggingSeams | null = null) {
	const scan = useSelectionFolderScan(api, (error: unknown) => logger.error('The selection-folder scan failed.', { error }))
	jobs.register(scan.job)
	const tagSeams = seams ?? NO_SEAMS
	const tagging = useTagRun({
		api: { start: api.startTagRun, log: api.logTagRun, removed: api.removedTagRun },
		pictures: pictureResolver(tagSeams.list, tagSeams.pairing),
		writable: tagSeams.writable,
		read: tagSeams.sidecars.read,
		writeTags: tagSeams.sidecars.writeTags,
	}, (error: unknown) => logger.error('The selection-folder tag run failed.', { error }))
	jobs.register(tagging.job)
	const trashing = useCopyTrash({ api: { trash: api.trash } }, (error: unknown) => logger.error('The selection-folder trash step failed.', { error }))
	jobs.register(trashing.job)
	const originalsProtected = tagSeams.originalsProtected ?? pageProtectsOriginals
	const openTrashBin = tagSeams.openTrashBin ?? openTrashBinPage

	/** Tells the user how a run ended: a toast, an error one that stays unless it went well. */
	function announce() {
		const report = tagging.report.value
		const mode = tagging.mode.value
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
	const readRun = () => api.latestTagRun().then(tagging.load)
	const logReadError = (error: unknown) => logger.error('Could not read the last selection-folder scan.', { error })
	/** *Scan again* over the folders of the last scan. */
	function scanAgain(): void {
		scan.start(scan.latest.value?.folders.map((folder) => folder.folderId) ?? []).catch((error: unknown) => logger.error('The selection-folder scan failed.', { error }))
	}
	/** Reads the last scan again, e.g. after step 2 or without an answer in time. */
	function reload(): Promise<void> {
		return scan.reload().catch(logReadError)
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
	const shown = ref(false)
	const close = () => (shown.value = false)
	const module = {
		api,
		scan,
		tagging,
		trashing,
		shown,
		originalsProtected,
		scanAgain,
		reload,
		/** Step 2: moves the verified copies to the trash bin, then reads the scan and the log again (SELFOLDERS-005). */
		async trash(pairs: readonly TrashPair[]) {
			await trashing.start(pairs)
			announceTrash()
			await Promise.all([reload(), readRun().catch((error: unknown) => logger.error('Could not read the last tag run.', { error }))])
		},
		/** Step 1: tags the targets in a new run over the folders. */
		async tag(targets: readonly TagTarget[], folderIds: readonly number[]) {
			await tagging.start(targets, folderIds)
			announce()
		},
		/** Tries the files of the last run that failed again. */
		async retryTags() {
			await tagging.retryFailed()
			announce()
		},
		/** *Remove these tags*: takes the logged tags of the last run off (SELFOLDERS-004.7). */
		async untag() {
			const run = tagging.run.value
			if (run === null) {
				return
			}
			await tagging.remove(run.runId, removalTargets(run.entries, memberPaths(scan.latest.value ?? { scan: null, folders: [], copies: [] })).targets)
			announce()
		},
		/** Shows the page and reads the last scan, unless a scan runs. */
		open() {
			shown.value = true
			if (scan.status.value === 'idle') {
				scan.reload().catch((error: unknown) => logger.error('Could not read the last selection-folder scan.', { error }))
			}
			if (tagging.status.value === 'idle') {
				readRun().catch((error: unknown) => logger.error('Could not read the last tag run.', { error }))
			}
		},
		/** Closes the page; a running scan goes on. */
		close,
	}
	/** The props and the back handler of `SelectionFoldersView`, bound in one `v-bind`. */
	return { ...module, view: { module, listFolders, onBack: close } }
}

/** The module as the app shell holds it. */
export type SelectionFolders = Omit<ReturnType<typeof useSelectionFolders>, 'view'>
