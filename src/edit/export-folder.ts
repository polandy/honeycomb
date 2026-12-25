// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { ViewStateApi } from '../settings/view-state-flow.ts'

import { computed, ref } from 'vue'
import { storedExportFolder } from '../logic/view-state.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The folder of the last export, kept in the user's view state (EDIT-008.15). */
export interface LastExportFolder {
	/** Its path, null before the first export. */
	readonly folder: Readonly<Ref<string | null>>
	/** Keeps the folder of an export that is done. */
	remember(path: string): void
}

/** The last export folder of the user; one used in this session wins over a late answer of the server. */
export function useLastExportFolder(viewState: ViewStateApi): LastExportFolder {
	const stored = ref<string | null>(null)
	const used = ref<string | null>(null)
	const folder = computed(() => used.value ?? stored.value)
	fireAndLog(viewState.loadViewState().then((state) => {
		stored.value = storedExportFolder(state)
	}), 'Could not read the last export folder; the photo\'s own is offered')

	return {
		folder,
		remember: (path) => {
			if (path !== folder.value) {
				used.value = path
				fireAndLog(viewState.saveViewState({ export_folder: path }), 'Could not save the last export folder')
			}
		},
	}
}
