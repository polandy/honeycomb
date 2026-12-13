// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicatesApi } from '../duplicates/duplicates-run.ts'
import type { DuplicateFile } from '../logic/duplicates.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Jobs } from '../shared/jobs.ts'

import { ref } from 'vue'
import { useDuplicatesRun } from '../duplicates/duplicates-run.ts'
import { etagVersion } from '../logic/duplicates.ts'

/** The preview tier of a group row's thumbnail. */
const THUMB_SIZE = 256

/** The preview tier of a copy in the group detail. */
const DETAIL_SIZE = 1024

/** The Duplicates run of the app shell, its background job and whether its view is shown (DUPLICATES-004). */
export function useAppDuplicates(api: DuplicatesApi, schedule: Schedule, jobs: Jobs, imageUrl: (fileId: number, size: number, mtime: number) => string) {
	const run = useDuplicatesRun(api, schedule)
	jobs.register(run.job)
	const shown = ref(false)

	return {
		run,
		shown,
		/** The thumbnail URL of a file, new with its etag. */
		thumbnail: (file: DuplicateFile) => imageUrl(file.fileId, THUMB_SIZE, etagVersion(file.etag)),
		/** The larger preview URL of a file for the group detail. */
		preview: (file: DuplicateFile) => imageUrl(file.fileId, DETAIL_SIZE, etagVersion(file.etag)),
		/** Shows the Duplicates view in place of the cull and loads the run and the groups. */
		open: () => {
			shown.value = true
			run.open()
		},
		/** Closes the view; a running run goes on. */
		close: () => (shown.value = false),
	}
}
