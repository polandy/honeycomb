import type { ListEntries } from '../folders/folder-count.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '../folders/navigation-items.ts'
import type { HashRunSeams } from '../hashes/hash-run.ts'
import type { MeasureImage, SaveQualityValues } from '../hashes/quality-values.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Jobs } from '../shared/jobs.ts'

import { ref } from 'vue'
import { useSimilarityRun } from '../hashes/similarity-run.ts'
import { waitSeconds } from '../logic/retry-after.ts'

/** The pages the navigation opens inside the app rather than on a page of their own (APP-001.34). */
export const IN_APP_PAGES: readonly Page[] = ['similarity', 'orphaned-sidecars']

/** What the app shell's Similarity run needs from the app's seams. */
export interface AppSimilaritySeams {
	readonly hashes: HashRunSeams
	readonly listEntries: ListEntries
	readonly pairing: () => PairingSettings
	readonly measureImage: MeasureImage
	readonly saveQualityValues: SaveQualityValues
	readonly schedule: Schedule
	readonly storage: BrowserStorage
	readonly clock: () => number
}

/** The Similarity run of the app shell, its background jobs and whether its view is shown (SERIES-004.34). */
export function useAppSimilarity(seams: AppSimilaritySeams, jobs: Jobs) {
	const run = useSimilarityRun({
		hashes: seams.hashes,
		sharpness: {
			listTree: async (path) => (await seams.listEntries(path, true)).entries,
			pairing: async () => seams.pairing(),
			measureImage: seams.measureImage,
			saveQualityValues: seams.saveQualityValues,
			wait: waitSeconds(seams.schedule),
		},
		storage: seams.storage,
		now: seams.clock,
	})
	jobs.register(run.job)
	const shown = ref(false)

	return {
		run,
		shown,
		/** Shows the Similarity view in place of the cull. */
		open: () => (shown.value = true),
		/** Closes the view; the run goes on. */
		close: () => (shown.value = false),
	}
}
