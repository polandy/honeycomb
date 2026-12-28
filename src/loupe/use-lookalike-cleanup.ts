// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicatesCleanup, ReadMerges } from '../duplicates/cleanup-job.ts'
import type { DuplicateRemoval } from '../logic/duplicates-cleanup.ts'
import type { LookalikeCopies } from '../logic/lookalike-group.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { CLEANUP_RESTORED, suggestedRemoval } from '../logic/duplicates-cleanup.ts'

/** What the group's copies section shows of the removal (LOUPE-005 *Copies to the trash bin*). */
export interface LookalikeRemovalView {
	readonly originalsProtected: boolean
	/** Whether *Move n copies to trash…* may start a run now. */
	readonly allowed: boolean
	/** The removal the confirmation asks about; null while none is open. */
	readonly confirming: DuplicateRemoval | null
	/** The cleanup whose card the group shows: a run started from this opening of the group; null for none. */
	readonly cleanup: DuplicatesCleanup | null
	readonly writeFlagsToXmp: boolean
	/** Reads what the confirmation says the merge writes; null without a cleanup. */
	readonly readMerges: ReadMerges | null
	/** Whether a locked copy can be handed to *Selection folders*. */
	readonly handOff: boolean
}

/** Watchers that see each change at once, so a run's files are known before the group closes. */
const SYNC = { flush: 'sync' } as const

/** What the removal needs of the app: the shared cleanup, the protection, and the cull and look-up to clean after it. */
export interface LookalikeCleanupContext {
	readonly cleanup: DuplicatesCleanup | null
	readonly originalsProtected: boolean
	readonly writeFlagsToXmp: () => boolean
	/** Whether *Selection folders* is there to take a locked copy. */
	readonly handOff: boolean
	/** Takes trashed files out of the open cull and the loupe. */
	readonly takeOut: (fileIds: ReadonlySet<number>) => void
	/** Forgets the look-up of these files (LOUPE-005 *Invalidation*). */
	readonly invalidate: (fileIds: readonly number[]) => void
}

/** Moves the copies of the group view to the trash bin through the duplicates cleanup, and takes them out of the cull when the group closes (LOUPE-005.19–.24). */
export function useLookalikeCleanup(context: LookalikeCleanupContext) {
	const { cleanup } = context
	const confirming = shallowRef<DuplicateRemoval | null>(null)
	/** A run was started from this opening of the group. */
	const ranHere = ref(false)
	/** The removal of the latest run whose files are not taken out of the cull yet. */
	let pending: DuplicateRemoval | null = null
	/** Every file the pending run's reports said were trashed, kept over *Try again*. */
	const trashed = new Set<number>()
	let open = false

	if (cleanup !== null) {
		watch(() => cleanup.report.value, (report) => {
			if (pending !== null) {
				report.restorable.flat().forEach((fileId) => trashed.add(fileId))
			}
		}, SYNC)
		watch(() => cleanup.going.value, (going) => !going && !open && flush(), SYNC)
	}

	/** Takes out of the cull what the pending run trashed, unless *Restore all* brought every copy back, and forgets the group's look-ups. */
	function flush(): void {
		const removal = pending
		if (removal === null || cleanup === null) {
			return
		}
		pending = null
		const back = cleanup.restored.value
		const allBack = cleanup.phase.value === CLEANUP_RESTORED && back !== null && back.gone === 0 && back.failed === 0
		if (!allBack && trashed.size > 0) {
			context.takeOut(new Set(trashed))
		}
		trashed.clear()
		context.invalidate(removal.group.copies.flatMap((copy) => copy.files.map((file) => file.fileId)))
	}

	const allowed = computed(() => cleanup !== null && !context.originalsProtected && !cleanup.going.value && !ranHere.value)
	const cardShown = computed(() => ranHere.value && cleanup !== null && cleanup.phase.value !== null)

	/** What the copies section shows. */
	const view = computed<LookalikeRemovalView>(() => ({
		originalsProtected: context.originalsProtected,
		allowed: allowed.value,
		confirming: confirming.value,
		cleanup: cardShown.value ? cleanup : null,
		writeFlagsToXmp: context.writeFlagsToXmp(),
		readMerges: cleanup?.readMerges ?? null,
		handOff: context.handOff,
	}))

	return {
		view,
		confirming,
		allowed,
		cardShown,
		/** Opens the confirmation for the group's copies marked *Remove*. */
		ask(copies: LookalikeCopies): void {
			confirming.value = allowed.value ? suggestedRemoval(copies) : null
		},
		cancel(): void {
			confirming.value = null
		},
		/** Runs the confirmed removal: the merge into the keeper, then the copies to the trash bin. */
		async confirm(): Promise<void> {
			const removal = confirming.value
			confirming.value = null
			if (removal === null || cleanup === null || !allowed.value) {
				return
			}
			ranHere.value = true
			pending = removal
			trashed.clear()
			await cleanup.run([removal])
		},
		/** The group opened: a new opening may remove again. */
		opened(): void {
			open = true
			ranHere.value = false
		},
		/** The group closed: what a run moved leaves the cull now, or when a run still going ends. */
		closed(): void {
			open = false
			confirming.value = null
			if (cleanup !== null && !cleanup.going.value) {
				flush()
			}
		},
	}
}
