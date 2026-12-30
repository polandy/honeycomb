// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { DeleteQueue } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { UnkeptName } from './delete-job-panel.ts'

import { shallowRef } from 'vue'
import { PICTURE_STATE } from '../logic/delete-queue.ts'
import { isUnkeptFailure } from '../logic/trash-report.ts'
import { unkeptReason } from './trash-text.ts'

/** The warning for files the trash bin would not keep: each file is asked about once, while the server goes on (ADR 0036, DELETE-005.14). */
export function useUnkeptAsk(nameOf: (fileId: PictureId) => string) {
	const asking = shallowRef<UnkeptName[] | null>(null)
	let asked = new Set<PictureId>()
	let ids: PictureId[] = []

	/** Opens the warning for the queue's unkept files not asked about yet; says whether it did. */
	function ask(queue: DeleteQueue): boolean {
		if (asking.value !== null) {
			return false
		}
		const files = queue.entries.filter(({ state }) => state === PICTURE_STATE.unkept)
			.flatMap(({ results }) => results.flatMap(({ fileId, result }) => (isUnkeptFailure(result) && !asked.has(fileId) ? [{ fileId, reason: unkeptReason(result) }] : [])))
		if (files.length === 0) {
			return false
		}
		files.forEach(({ fileId }) => asked.add(fileId))
		ids = files.map(({ fileId }) => fileId)
		asking.value = files.map(({ fileId, reason }) => ({ name: nameOf(fileId), reason }))
		return true
	}

	/** Closes the warning and answers the files it named. */
	function answered(): readonly PictureId[] {
		const named = ids
		ids = []
		asking.value = null
		return named
	}

	/** Forgets what was asked, for another run. */
	function reset(): void {
		asked = new Set()
		answered()
	}

	return { asking, ask, answered, reset }
}
