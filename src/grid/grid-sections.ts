// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { GridLayout } from '../logic/grid-layout.ts'
import type { GridSection, SectionGroup } from '../logic/subtree-sections.ts'

import { computed, ref, watch } from 'vue'
import { nearPendingGroups, pendingAfterLast } from '../logic/grid-layout.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What the grid's sections of a large subtree read and drive (BROWSE-005). */
export interface GridSectionsTargets<P> {
	readonly sections: () => readonly GridSection[] | null
	readonly groups: () => readonly SectionGroup[]
	readonly layout: () => GridLayout
	readonly height: () => number
	readonly scrollTop: Ref<number>
	readonly focused: Ref<number>
	readonly scroller: () => HTMLElement | null
	readonly reveal: (index: number) => Promise<void>
	/** Names the folders of the sections near the viewport, nearest first. */
	readonly near: (folders: string[]) => void
	readonly pictures: () => readonly P[]
	/** The key a picture keeps when the cull pairs its pictures again. */
	readonly keyOf: (picture: P) => number
}

/** Lists the sections near the viewport, keeps the grid's place while they list and waits for the last one on End. */
export function useGridSections<P>(targets: GridSectionsTargets<P>) {
	/** Whether End waits for the last section's listing. */
	const ending = ref(false)
	let named = ''

	/** The top of each group's first placeholder row, which shows a failed section's error. */
	const firstPending = computed(() => {
		const tops = new Map<number, number>()
		for (const row of targets.layout().rows) {
			if (row.kind === 'pending' && !tops.has(row.group)) {
				tops.set(row.group, row.top)
			}
		}
		return tops
	})

	/** Whether the last section is still to list, so End waits for it. */
	const lastWaits = () => pendingAfterLast(targets.layout()) && targets.groups().at(-1)?.state !== 'failed'

	watch([targets.layout, targets.scrollTop, targets.height], ([layout, top, height]) => {
		const folders = targets.sections() === null ? [] : nearPendingGroups(layout, top, height).map((group) => targets.groups()[group]!.folder)
		const key = folders.join('\n')
		if (folders.length > 0 && key !== named) {
			targets.near(folders)
		}
		named = key
		if (ending.value && !lastWaits()) {
			ending.value = false
			fireAndLog(targets.reveal(Math.max(0, targets.pictures().length - 1)), 'Could not focus the last photo of the subtree')
		}
	}, { flush: 'post' })

	// Another subtree starts at the top.
	watch(() => targets.sections()?.[0]?.folder ?? null, () => {
		targets.scroller()!.scrollTop = targets.scrollTop.value = targets.focused.value = 0
		ending.value = false
	})

	/** Keeps the scroll position and the focused photo while a section's photos join the grid; true when it did. */
	function held(previous: readonly P[], next: readonly P[]): boolean {
		const joined = new Map(next.map((picture, index) => [targets.keyOf(picture), index]))
		if (targets.sections() === null || next.length <= previous.length || !previous.every((picture) => joined.has(targets.keyOf(picture)))) {
			return false
		}
		const kept = previous[targets.focused.value]
		targets.focused.value = kept === undefined ? 0 : joined.get(targets.keyOf(kept))!
		return true
	}

	/** Scrolls to the last section and waits for its listing; false when no section waits (BROWSE-005.9). */
	function last(): boolean {
		if (targets.sections() === null || !lastWaits()) {
			return false
		}
		const top = Math.max(0, targets.layout().totalHeight - targets.height())
		targets.scroller()!.scrollTop = targets.scrollTop.value = top
		ending.value = true
		return true
	}

	return { ending, firstPending, held, last }
}
