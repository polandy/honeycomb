import type { Folder } from '../api/index.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { Jobs } from '../shared/jobs.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanApi } from './scan-run.ts'
import type { Candidate, TagRun } from './selection-folders-api.ts'
import type { ListFolderEntries } from './tag-pictures.ts'
import type { TagTarget } from './tag-plan.ts'
import type { TagRunApi } from './tag-run.ts'

import { ref } from 'vue'
import { logger } from '../shared/logger.ts'
import { useSelectionFolderScan } from './scan-run.ts'
import { folderCandidate, latestScan, latestTagRun, listCandidates, logTagRun, removedTagRun, runScan, saveFolder, savePairFlags, startScan, startTagRun, stopScan } from './selection-folders-api.ts'
import { tagEndText, tagFailedText, untagFailedText } from './selection-folders-text.ts'
import { pictureResolver } from './tag-pictures.ts'
import { memberPaths, removalTargets } from './tag-plan.ts'
import { useTagRun } from './tag-run.ts'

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
}

/** What the tag step takes from the app shell: the sidecar writer, the folder listing and the toasts (SELFOLDERS-004). */
export interface TaggingSeams {
	readonly sidecars: Pick<SidecarWrites, 'read' | 'writeTags'>
	readonly list: ListFolderEntries
	readonly pairing: () => PairingSettings
	readonly writable: (picture: Picture<ListingEntry>) => boolean
	readonly toast: { readonly show: (text: string) => void, readonly showError: (text: string) => void }
}

const SERVER_API: SelectionFoldersApi = { start: startScan, run: runScan, stop: stopScan, latest: latestScan, candidates: listCandidates, folder: folderCandidate, savePair: savePairFlags, saveFolder, startTagRun, logTagRun, removedTagRun, latestTagRun }

/** The module's one registration point in the app shell: its scan job, its page and whether it is shown (SELFOLDERS-001, ADR 0104). */
export function useSelectionFolders(jobs: Jobs, listFolders: (path: string) => Promise<Folder[]>, api: SelectionFoldersApi = SERVER_API, seams: TaggingSeams | null = null) {
	const scan = useSelectionFolderScan(api, (error: unknown) => logger.error('The selection-folder scan failed.', { error }))
	jobs.register(scan.job)
	const tagging = useTagRun({
		api: { start: api.startTagRun, log: api.logTagRun, removed: api.removedTagRun },
		pictures: seams === null ? () => Promise.reject(new Error('The tag step has no listing.')) : pictureResolver(seams.list, seams.pairing),
		writable: (picture) => seams?.writable(picture) ?? false,
		read: (pictures) => seams?.sidecars.read(pictures) ?? Promise.resolve({ tagged: [] }),
		writeTags: (pictures, change) => seams?.sidecars.writeTags(pictures, change) ?? Promise.reject(new Error('The tag step has no tag writer.')),
	}, (error: unknown) => logger.error('The selection-folder tag run failed.', { error }))
	jobs.register(tagging.job)

	/** Tells the user how a run ended: a toast, an error one that stays unless it went well. */
	function announce() {
		const report = tagging.report.value
		const state = tagging.status.value
		const mode = tagging.mode.value
		if (report === null && state !== 'failed') {
			return
		}
		if (state === 'failed') {
			seams?.toast.showError(mode === 'tag' ? tagFailedText() : untagFailedText())
		} else if (state === 'done' || state === 'partial' || state === 'stopped') {
			const place = tagging.place.value
			const text = tagEndText(mode, state, report?.done ?? 0, place?.total ?? 0, report?.failed.length ?? 0)
			if (state === 'partial') {
				seams?.toast.showError(text)
			} else {
				seams?.toast.show(text)
			}
		}
	}
	const readRun = () => api.latestTagRun().then(tagging.load)
	const shown = ref(false)
	const close = () => (shown.value = false)
	const module = {
		api,
		scan,
		tagging,
		shown,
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
