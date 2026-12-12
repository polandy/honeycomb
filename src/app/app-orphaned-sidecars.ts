// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { OrphanedSidecarApi } from '../trash/orphaned-sidecars-run.ts'

import { ref } from 'vue'
import { logger } from '../shared/logger.ts'
import { useOrphanedSidecars } from '../trash/orphaned-sidecars-run.ts'

/** The orphaned sidecars run of the app shell, its background job and whether its view is shown (XMP-009.19). */
export function useAppOrphanedSidecars(api: OrphanedSidecarApi, storage: BrowserStorage, jobs: Jobs) {
	const run = useOrphanedSidecars({ ...api, storage })
	jobs.register(run.job)
	run.attach().catch((error: unknown) => logger.error('Could not take up the orphaned-sidecar trash job.', { error }))
	const shown = ref(false)

	return {
		run,
		shown,
		/** Shows the Orphaned sidecars view in place of the cull. */
		open: () => (shown.value = true),
		/** Closes the view; the run goes on. */
		close: () => (shown.value = false),
	}
}
