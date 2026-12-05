// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ViewStateApi } from '../settings/view-state-flow.ts'

import { computed, ref } from 'vue'
import { decidedIn, hintYear, MIN_DECIDED_FOR_REVIEW, parseClosedYear, reviewYear } from '../logic/year-review.ts'
import { logger } from '../shared/logger.ts'

/** Reads the pictures decided in a year. */
export type DecidedIn = (year: number) => Promise<number>

/** The browser's local day as YYYY-MM-DD. */
export function browserDay(): string {
	const now = new Date()
	return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-')
}

/** The year-in-review hint of the navigation (STATS-001.26): read once, it shows for a year not yet closed with enough decided pictures and stores the year when it is. */
export function useYearReviewHint(api: ViewStateApi, today: () => string, decided: DecidedIn) {
	const closed = ref<number | null>(null)
	const loaded = ref(false)
	const enough = ref(false)

	api.loadViewState().then((answer) => {
		closed.value = parseClosedYear(answer)
		loaded.value = true
	}).catch((error: unknown) => logger.error('Could not read the closed year-in-review hint.', { error }))

	const due = reviewYear(today())
	if (due !== null) {
		decided(due).then((count) => {
			enough.value = count >= MIN_DECIDED_FOR_REVIEW
		}).catch((error: unknown) => logger.error('Could not count the decided pictures of the year.', { error }))
	}

	const year = computed(() => (loaded.value && enough.value ? hintYear(today(), closed.value) : null))

	return {
		year,
		/** Hides the hint at once and stores its year; a failed write keeps it away for this visit. */
		close() {
			const shown = reviewYear(today())
			if (!loaded.value || shown === null) {
				return
			}
			closed.value = shown
			api.saveViewState({ year_review_hint_closed: shown }).catch((error: unknown) => logger.error('Could not save the closed year-in-review hint.', { error }))
		},
	}
}
