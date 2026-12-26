// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from '../logic/long-press.ts'
import type { LookalikeAnswer, LookalikeChip } from '../logic/lookalikes.ts'
import type { LookalikeState } from './loupe-lookalikes.ts'

import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import { isLookupBusy, lookupLookalikes } from '../api/lookalikes.ts'
import { lookalikeChip } from './lookalike-chip.ts'
import { createLookalikeLookup, createLookalikePlaces } from './loupe-lookalikes.ts'

/** The places of this page's open requests, kept while the loupe closes and opens again. */
const PAGE_PLACES = createLookalikePlaces()

/** Follows the shown photo with the look-up of its copies and similar photos, and gives the chip and the state for the group view (LOUPE-001.44, LOUPE-005.6). */
export function useLoupeLookalikes(options: {
	/** The file shown now, its mtime telling a changed file from the cached one (LOUPE-005.3); null where the source looks nothing up. */
	readonly member: () => { readonly fileId: number, readonly mtime: number } | null
	/** Asks the server; the real request unless a test passes its own. */
	readonly fetch?: ((fileId: number) => Promise<LookalikeAnswer>) | undefined
	readonly schedule: Schedule
}) {
	const lookup = createLookalikeLookup<LookalikeAnswer>({
		clock: { after: (ms, run) => options.schedule(run, ms) },
		places: PAGE_PLACES,
		fetch: options.fetch ?? lookupLookalikes,
		isBusy: isLookupBusy,
	})
	const state = shallowRef<LookalikeState<LookalikeAnswer>>(lookup.state())
	const stop = lookup.subscribe((next) => void (state.value = next))
	const key = computed(() => {
		const member = options.member()
		return member === null ? null : `${member.fileId}:${member.mtime}`
	})
	watch(key, (shown) => {
		const target = options.member()
		if (shown === null || target === null) {
			lookup.hide()
		} else {
			lookup.show({ fileId: target.fileId, etag: String(target.mtime) })
		}
	}, { immediate: true })
	onBeforeUnmount(() => {
		stop()
		lookup.hide()
	})
	const chip = computed<LookalikeChip | null>(() => lookalikeChip(state.value))
	return { chip, state, retry: lookup.retry, invalidate: lookup.invalidate, refresh: lookup.refresh }
}
