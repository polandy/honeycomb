<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { CopyFlow } from '../copy/copy-flow.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { MoveFlow } from '../move/move-flow.ts'
import type { SidecarFlow } from '../sidecars/sidecar-flow.ts'
import type { DeleteFlow } from '../trash/delete-flow.ts'

import { computed } from 'vue'
import CopyDialogs from './CopyDialogs.vue'
import DeleteDialogs from './DeleteDialogs.vue'
import MoveDialogs from './MoveDialogs.vue'
import SidecarDialogs from './SidecarDialogs.vue'
import { pictureState } from '../logic/xmp-cache.ts'

const props = withDefaults(defineProps<{
	deleting: DeleteFlow
	moving: MoveFlow
	copying: CopyFlow
	/** The rejected pictures a review says were rejected with their series. */
	seriesRejects: ReadonlySet<Picture<SourceEntry>>
	/** The library roots, which the copy dialog's scope *Library* lists. */
	roots: readonly string[]
	sidecars: SidecarFlow
	folderSet: FolderSet
	/** How many folders the cull shows. */
	folders: number
	listFolders: (path: string) => Promise<Folder[]>
	imageUrl: ImageUrlFor
	/** Where the dialogs open, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
	/** Whether a first-use dialog of the loupe is open, so the sidecar note waits for it. */
	held?: boolean
	/** Whether an admin allows deleting for good; off hides *Delete permanently* and *Replace permanently* (DELETE-002.39). */
	permanentDelete?: boolean
}>(), { permanentDelete: true, container: undefined })

const deleting = props.deleting
const ratingOnlyRejects = computed(() => (deleting.dialog.value?.kind === 'summary' ? deleting.dialog.value.pictures.filter((picture) => pictureState(picture, props.sidecars.sync.rows.value).ratingOnlyReject) : []))
</script>

<template>
	<DeleteDialogs
		:dialog="deleting.shownDialog.value"
		:rejected="deleting.rejected.value"
		:seriesRejects="props.seriesRejects"
		:rawRemoval="deleting.rawRemoval.value"
		:ratingOnlyRejects="ratingOnlyRejects"
		:folderSet="props.folderSet"
		:folders="props.folders"
		:busy="deleting.busy.value"
		:progress="deleting.progress.value"
		:run="deleting.run.value"
		:runVisible="deleting.visible.value"
		:stalled="deleting.stalled.value"
		:permanentDelete="props.permanentDelete"
		:container="props.container"
		@rescue="deleting.rescue"
		@toggleKeepRaw="deleting.toggleKeepRaw"
		@continue="deleting.continueToSummary"
		@back="deleting.backToReview"
		@close="deleting.close"
		@confirm="deleting.confirm"
		@retry="deleting.retry"
		@reload="deleting.reload"
		@stop="deleting.stop"
		@background="deleting.keepWorking" />
	<SidecarDialogs
		:flow="props.sidecars"
		:folderSet="props.folderSet"
		:container="props.container"
		:held="props.held" />
	<CopyDialogs
		:flow="props.copying"
		:roots="props.roots"
		:listFolders="props.listFolders"
		:container="props.container" />
	<MoveDialogs
		:flow="props.moving"
		:folderSet="props.folderSet"
		:listFolders="props.listFolders"
		:imageUrl="props.imageUrl"
		:permanentDelete="props.permanentDelete"
		:container="props.container" />
</template>
