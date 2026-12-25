import type { CountState } from '../logic/decision.ts'
import type { FolderRow } from '../logic/folder-row.ts'

import { computed, shallowRef } from 'vue'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { COUNT_STATE } from '../logic/decision.ts'

/** What the open cull asks of itself to say whether its decided count can be shown. */
export interface CountSources {
	/** Whether sidecars are still read. */
	readonly reading: () => boolean
	/** Whether a folder set is open, which done folders can count in. */
	readonly open: () => boolean
}

/** The rows of *Folders*, from which the cull takes the done folders (FOLDERS-006.19), and whether its decided count can be shown. */
export function useFolderRows(sources: CountSources) {
	const source = shallowRef<{ rows: () => readonly FolderRow[], settled: () => boolean, failed: () => boolean }>({ rows: () => [], settled: () => true, failed: () => false })

	/** Takes the rows of *Folders*, whether their first read is in and whether it failed. */
	function take(rows: () => readonly FolderRow[], settled: () => boolean = () => true, failed: () => boolean = () => false): void {
		source.value = { rows, settled, failed }
	}

	/** Whether the decided count can be shown: sidecars and the first rows are read, or the rows cannot be (DECISIONS-002.26). */
	const countState = computed<CountState>(() => {
		if (sources.reading() || !source.value.settled()) {
			return COUNT_STATE.SETTLING
		}
		return sources.open() && source.value.failed() ? COUNT_STATE.UNKNOWN : COUNT_STATE.FINAL
	})

	return { rows: () => source.value.rows(), take, countState }
}
