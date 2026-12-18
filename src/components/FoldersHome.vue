<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { FolderDeleteFlow } from '../folders/folder-delete-flow.ts'
import type { FolderMenuExtension } from '../folders/folder-menu-entry.ts'
import type { FoldersHome } from '../folders/folders-home.ts'
import type { ImmichFolders } from '../immich/immich-folders.ts'
import type { LibraryRawsFlow } from '../trash/library-raws-flow.ts'
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import FoldersScreen from './FoldersScreen.vue'
import ImmichFolderRoots from './ImmichFolderRoots.vue'
import LibrarySetup from './LibrarySetup.vue'

const props = defineProps<{
	home: FoldersHome
	/** The flow of *Delete rejected…*; none hides its entries (DELETE-005). */
	rejects?: LibraryRejectsFlow | null
	/** The flow of *RAWs…* and *Remove RAWs…* (DELETE-006). */
	raws?: LibraryRawsFlow | null
	listFolders: (path: string) => Promise<Folder[]>
	/** Whether an admin protects the originals, which hides *Move folder…* (MOVE-004.31). */
	originalsProtected?: boolean
	/** The albums of the Immich connections as rows below the folders; none hides them (IMMICH-005.6). */
	immich?: { readonly folders: ImmichFolders, readonly connections: readonly { readonly id: string, readonly label: string, readonly total: number | null }[] } | null
	/** The flow of *Delete folder…* (DELETE-007). */
	folderDelete?: FolderDeleteFlow | null
	/** A module's entry under *Organise* of a folder's ⋯ menu (SELFOLDERS-001.13). */
	organise?: FolderMenuExtension | null
}>()
const emit = defineEmits<{
	cullAlbum: [connectionId: string, albumId: string | null]
}>()
</script>

<template>
	<div class="folders-home">
		<LibrarySetup
			v-if="props.home.roots.value.length === 0"
			:listFolders="props.listFolders"
			:check="props.home.check"
			@save="props.home.saveRoots" />
		<FoldersScreen
			v-else
			:folders="props.home"
			:roots="props.home.roots.value"
			:now="props.home.now"
			:focusRow="props.home.changed.value"
			:marking="props.home.marking.value"
			:includeSubfolders="props.home.includeSubfolders.value"
			:hideDone="props.home.hideDone.value"
			:originalsProtected="props.originalsProtected"
			:last="props.home.last.value"
			:rejects="props.rejects ?? null"
			:raws="props.raws ?? null"
			:folderDelete="props.folderDelete ?? null"
			:organise="props.organise ?? null"
			:albumsDone="props.immich?.folders.tally.value ?? null"
			@cull="props.home.cull"
			@markDone="props.home.markDone"
			@reopen="props.home.reopen"
			@markAllDone="props.home.markAllDone"
			@reopenAll="props.home.reopenAll"
			@cullNew="props.home.cullNew"
			@moveFolder="props.home.moveFolder"
			@browse="props.home.browse"
			@continue="props.home.continueLast"
			@update:includeSubfolders="props.home.setIncludeSubfolders"
			@update:hideDone="props.home.setHideDone">
			<ImmichFolderRoots
				v-if="props.immich"
				:connections="props.immich.connections"
				:folders="props.immich.folders"
				@cull="(connectionId, albumId) => emit('cullAlbum', connectionId, albumId)" />
		</FoldersScreen>
	</div>
</template>

<style scoped>
.folders-home {
	overflow: auto;
	height: 100%;
}
</style>
