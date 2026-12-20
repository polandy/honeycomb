// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicatesApi } from '../duplicates/duplicates-run.ts'
import type { DuplicateFile } from '../logic/duplicates.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Settings } from '../logic/settings.ts'
import type { LoupeRemovalContext } from '../loupe/take-out-of-cull.ts'
import type { Jobs } from '../shared/jobs.ts'

import { computed, ref, watch } from 'vue'
import { useDuplicatesCleanup } from '../duplicates/cleanup-job.ts'
import { useDuplicatesRun } from '../duplicates/duplicates-run.ts'
import { useFolderPairs } from '../duplicates/folder-pairs-run.ts'
import { useRecentCleanups } from '../duplicates/recent-cleanups.ts'
import { etagVersion } from '../logic/duplicates.ts'
import { takeOutOfCull } from '../loupe/take-out-of-cull.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The preview tier of a group row's thumbnail. */
const THUMB_SIZE = 256

/** The preview tier of a copy in the group detail. */
const DETAIL_SIZE = 1024

/** What the page reads from the app shell: the settings and whether the admin protects the originals. */
export interface DuplicatesPageContext {
	readonly settings: () => Pick<Settings, 'libraryRoots' | 'writeFlagsToXmp'>
	readonly originalsProtected: boolean
	/** Opens *Selection folders* on a locked folder; absent while the module is removed (DUPLICATES-006, ADR 0104). */
	readonly openSelectionFolder?: (folder: { folderId: number, path: string }) => void
}

/** The Duplicates run and cleanup of the app shell, their background jobs and whether the view is shown (DUPLICATES-004, DUPLICATES-006). */
export function useAppDuplicates(api: DuplicatesApi, schedule: Schedule, jobs: Jobs, imageUrl: (fileId: number, size: number, mtime: number) => string, page: DuplicatesPageContext) {
	const run = useDuplicatesRun(api, schedule)
	jobs.register(run.job)
	const folderPairs = api.folderPairs === undefined ? null : useFolderPairs(api.folderPairs)
	const recentCleanups = api.recentCleanups === undefined ? null : useRecentCleanups(api.recentCleanups)
	const cleanup = api.cleanup === undefined
		? null
		: useDuplicatesCleanup(api.cleanup, () => page.settings().writeFlagsToXmp, () => {
				fireAndLog(run.reload(), 'Listing the duplicate groups after a cleanup failed')
				fireAndLog(folderPairs?.reload() ?? Promise.resolve(), 'Listing the folder pairs after a cleanup failed')
				fireAndLog(recentCleanups?.reload() ?? Promise.resolve(), 'Listing the recent cleanups after a cleanup failed')
			})
	if (cleanup !== null) {
		jobs.register(cleanup.job)
	}
	const shown = ref(false)
	// A scan that starts or ends changes which folders share copies.
	watch(() => run.run.value?.state, (state, before) => before !== undefined && state !== before && fireAndLog(folderPairs?.reload() ?? Promise.resolve(), 'Listing the folder pairs after a scan failed'))

	/** The thumbnail URL of a file, new with its etag. */
	const thumbnail = (file: DuplicateFile) => imageUrl(file.fileId, THUMB_SIZE, etagVersion(file.etag))
	/** The larger preview URL of a file for the group detail. */
	const preview = (file: DuplicateFile) => imageUrl(file.fileId, DETAIL_SIZE, etagVersion(file.etag))
	/** The props of the Duplicates view. */
	const view = computed(() => ({
		duplicates: run,
		cleanup,
		folderPairs,
		recentCleanups,
		pairRule: api.pairRule ?? null,
		openSelectionFolder: page.openSelectionFolder ?? null,
		originalsProtected: page.originalsProtected,
		writeFlagsToXmp: page.settings().writeFlagsToXmp,
		roots: page.settings().libraryRoots,
		imageUrl: thumbnail,
		previewUrl: preview,
	}))

	return {
		run,
		cleanup,
		shown,
		view,
		thumbnail,
		preview,
		/** Shows the Duplicates view in place of the cull and loads the run and the groups. */
		open: () => {
			shown.value = true
			run.open()
			fireAndLog(folderPairs?.open() ?? Promise.resolve(), 'Opening the folder pairs failed')
			fireAndLog(recentCleanups?.reload() ?? Promise.resolve(), 'Listing the recent cleanups on opening the page failed')
		},
		/** What the loupe's group view removes copies with: this cleanup, the hand-off and taking trashed files out of the cull (LOUPE-005). */
		forLoupe: (...cullAndLoupe: Parameters<typeof takeOutOfCull>): LoupeRemovalContext => ({ cleanup, openSelectionFolder: page.openSelectionFolder ?? null, takeOut: takeOutOfCull(...cullAndLoupe) }),
		/** Closes the view; a running run goes on. */
		close: () => (shown.value = false),
	}
}
