// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readonly, shallowRef } from 'vue'
import { logger } from '../shared/logger.ts'

/** The steps waiting for a sidecar read before they are decided, counted so leaving asks for them (XMP-003.55, XMP-008.19). */
export function useWaitingSteps() {
	const waiting = new Set<Promise<unknown>>()
	const count = shallowRef(0)

	/** Runs `decide` once the reads answered. */
	function after(reads: readonly Promise<unknown>[], decide: () => void) {
		const later: Promise<unknown> = Promise.all(reads).then(decide)
			.catch((error: unknown) => logger.error('Could not decide the photos once their sidecars were read', { error }))
			.finally(() => {
				waiting.delete(later)
				count.value = waiting.size
			})
		waiting.add(later)
		count.value = waiting.size
	}

	/** Resolves once every waiting step is decided, so its writes are queued (XMP-003.30). */
	async function flush() {
		while (waiting.size > 0) {
			await Promise.all([...waiting])
		}
	}

	return { after, flush, count: readonly(count) }
}
