import type { ConnectionStatus, ImmichConnection } from '../logic/immich-connections.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichFoldersApi, ImmichFoldersOptions } from './immich-folders.ts'

import { computed, watch } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useImmichFolders } from './immich-folders.ts'

/** What the roots need of the app's Immich flow. */
export interface ImmichRootsContext extends ImmichFoldersOptions {
	api: ImmichFoldersApi
	connections: () => readonly ImmichConnection[]
	statusOf: (connectionId: string) => ConnectionStatus | null
	/** Opens the connection's library, or one of its albums, as a cull (IMMICH-005.21). */
	open: (connectionId: string, albumId: string | null) => void
}

/** The props and listener of *Folders* for the Immich connections as its roots, with the albums done tally loaded as they change (IMMICH-005.6, .19). */
export function useImmichRoots(context: ImmichRootsContext) {
	const folders = useImmichFolders(context.api, context)
	watch(() => context.connections().map((each) => each.id), (ids) => fireAndLog(folders.loadTally(ids), 'Could not count the Immich albums done'), { immediate: true })
	const roots = computed(() => ({ folders, connections: context.connections().map((each) => ({ id: each.id, label: each.label, total: context.statusOf(each.id)?.total ?? null })) }))
	return computed(() => ({ immich: roots.value, onCullAlbum: context.open }))
}
