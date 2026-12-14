import type { Folder } from '../api/index.ts'
import type { Jobs } from '../shared/jobs.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanApi } from './scan-run.ts'
import type { Candidate } from './selection-folders-api.ts'

import { ref } from 'vue'
import { logger } from '../shared/logger.ts'
import { useSelectionFolderScan } from './scan-run.ts'
import { folderCandidate, latestScan, listCandidates, runScan, saveFolder, savePairFlags, startScan, stopScan } from './selection-folders-api.ts'

export { default as SelectionFoldersView } from './components/SelectionFoldersView.vue'

/** Every server call of the module. */
export interface SelectionFoldersApi extends ScanApi {
	readonly candidates: () => Promise<Candidate[]>
	readonly folder: (path: string) => Promise<Candidate>
	readonly savePair: (copyId: number, flags: { excluded?: boolean, notACopy?: boolean }) => Promise<void>
	readonly saveFolder: (folderId: number, changes: { included?: boolean, trip?: string }) => Promise<void>
}

const SERVER_API: SelectionFoldersApi = { start: startScan, run: runScan, stop: stopScan, latest: latestScan, candidates: listCandidates, folder: folderCandidate, savePair: savePairFlags, saveFolder }

/** The module's one registration point in the app shell: its scan job, its page and whether it is shown (SELFOLDERS-001, ADR 0104). */
export function useSelectionFolders(jobs: Jobs, listFolders: (path: string) => Promise<Folder[]>, api: SelectionFoldersApi = SERVER_API) {
	const scan = useSelectionFolderScan(api, (error: unknown) => logger.error('The selection-folder scan failed.', { error }))
	jobs.register(scan.job)
	const shown = ref(false)
	const close = () => (shown.value = false)
	const module = {
		api,
		scan,
		shown,
		/** Shows the page and reads the last scan, unless a scan runs. */
		open() {
			shown.value = true
			if (scan.status.value === 'idle') {
				scan.reload().catch((error: unknown) => logger.error('Could not read the last selection-folder scan.', { error }))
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
