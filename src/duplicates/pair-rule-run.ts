// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPair, PairSide } from '../logic/folder-pairs.ts'
import type { PairRulePreview } from '../logic/pair-rule.ts'

import { ref, shallowRef } from 'vue'
import { keptPath } from '../logic/pair-rule.ts'
import { logger } from '../shared/logger.ts'

/** What the log says when a rule could not be saved. */
export const SAVE_FAILED = 'Saving the pair rule failed'

/** What the log says when a preview could not be loaded. */
export const PREVIEW_FAILED = 'Loading the rule preview failed'

/** The server calls of the pair rule (DUPLICATES-007). */
export interface PairRuleApi {
	readonly save: (a: string, b: string, keep: string | null) => Promise<void>
	readonly preview: (a: string, b: string, keep: string) => Promise<PairRulePreview>
}

/** The rule of one pair: the pick saved at once, the stored rule kept on a failure, and the preview of the stored rule. */
export function usePairRule(api: PairRuleApi, pair: () => FolderPair, saved: () => void) {
	const stored = ref<PairSide | null>(pair().keep)
	const picked = ref<PairSide | null>(pair().keep)
	const saving = ref(false)
	const saveFailed = ref(false)
	const preview = shallowRef<PairRulePreview | null>(null)
	const previewFailed = ref(false)
	/** Counts the previews asked for, so an older answer is dropped. */
	let asked = 0
	/** The last pick made while a save ran; it is saved next. */
	let waiting: { side: PairSide | null } | null = null

	/** The pick made while a save ran, taken once. */
	function takeWaiting(): { side: PairSide | null } | null {
		const next = waiting
		waiting = null
		return next
	}

	/** Loads the preview of the stored rule; none without one. */
	async function loadPreview(): Promise<void> {
		const own = ++asked
		const current = pair()
		const keep = keptPath(current, stored.value)
		previewFailed.value = false
		preview.value = null
		if (keep === null) {
			return
		}
		try {
			const answer = await api.preview(current.a.path, current.b.path, keep)
			if (own === asked) {
				preview.value = answer
			}
		} catch (error) {
			logger.warn(PREVIEW_FAILED, { error })
			previewFailed.value = own === asked
		}
	}

	/** Saves `side` as the pair's rule; a failure puts the pick back to the stored rule (DUPLICATES-007.12). */
	async function pick(side: PairSide | null): Promise<void> {
		picked.value = side
		if (saving.value) {
			waiting = { side }
			return
		}
		waiting = null
		if (side === stored.value) {
			return
		}
		saving.value = true
		saveFailed.value = false
		const current = pair()
		let done = false
		try {
			await api.save(current.a.path, current.b.path, keptPath(current, side))
			stored.value = side
			done = true
			saved()
		} catch (error) {
			logger.warn(SAVE_FAILED, { error })
			saveFailed.value = true
			picked.value = stored.value
			waiting = null
		} finally {
			saving.value = false
		}
		if (done) {
			await loadPreview()
		}
		const next = takeWaiting()
		if (next !== null) {
			await pick(next.side)
		}
	}

	return { stored, picked, saving, saveFailed, preview, previewFailed, pick, loadPreview }
}
