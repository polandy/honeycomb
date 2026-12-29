<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { RawRemoval } from '../logic/raw-removal.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { DeleteDialog } from '../trash/delete-flow.ts'
import type { TrashRun } from '../trash/trash-run.ts'

import DeleteReport from './DeleteReport.vue'
import DeleteSummary from './DeleteSummary.vue'
import PermanentDeleteWarning from './PermanentDeleteWarning.vue'
import RawRemovalSummary from './RawRemovalSummary.vue'
import RejectReview from './RejectReview.vue'
import TrashRunDialog from './TrashRunDialog.vue'

const props = withDefaults(defineProps<{
	/** The open step of the delete, if any. */
	dialog: DeleteDialog | null
	rejected: readonly Picture<ListingEntry>[]
	/** The rejected pictures the review says were rejected with their series. */
	seriesRejects?: ReadonlySet<Picture<SourceEntry>> | undefined
	/** What *Remove RAWs* does while its summary is open. */
	rawRemoval: RawRemoval | null
	/** The rejects of the review that only a sidecar's `xmp:Rating` -1 rejects. */
	ratingOnlyRejects?: readonly Picture<ListingEntry>[] | undefined
	folderSet: FolderSet
	/** How many folders the cull shows. */
	folders: number
	busy: boolean
	/** How many photos the running delete has sent. */
	progress?: SendProgress | null | undefined
	/** The trash run, shown in place of the open step while it goes in the foreground (DELETE-002.13). */
	run?: TrashRun | null
	/** Whether the run's dialog is shown; a background run hides it. */
	runVisible?: boolean
	/** Whether the run has had no answer for 10 s. */
	stalled?: boolean
	/** Where the dialogs open, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
	/** Whether the delete for good may be offered; true unless an admin turned it off. */
	permanentDelete?: boolean
}>(), { permanentDelete: true, run: null, runVisible: false, stalled: false, ratingOnlyRejects: undefined, seriesRejects: undefined, progress: undefined, container: undefined })

const emit = defineEmits<{
	rescue: [picture: Picture<ListingEntry>]
	toggleKeepRaw: [picture: Picture<ListingEntry>]
	continue: []
	back: []
	close: []
	confirm: []
	retry: []
	reload: []
	stop: []
	background: []
}>()
</script>

<template>
	<TrashRunDialog
		v-if="props.runVisible && props.run !== null"
		:run="props.run"
		:stalled="props.stalled"
		:container="props.container"
		@stop="emit('stop')"
		@background="emit('background')" />
	<RejectReview
		v-else-if="props.dialog?.kind === 'review'"
		:pictures="props.rejected"
		:seriesRejects="props.seriesRejects"
		:folderSet="props.folderSet"
		:folders="props.folders"
		:container="props.container"
		@rescue="emit('rescue', $event)"
		@cancel="emit('close')"
		@confirm="emit('continue')" />
	<DeleteSummary
		v-else-if="props.dialog?.kind === 'summary'"
		:pictures="props.dialog.pictures"
		:folderSet="props.folderSet"
		:fromReview="props.dialog.fromReview"
		:ratingOnlyRejects="props.dialog.fromReview ? props.ratingOnlyRejects : []"
		:busy="props.busy"
		:progress="props.progress"
		:container="props.container"
		@back="emit('back')"
		@cancel="emit('close')"
		@confirm="emit('confirm')" />
	<RawRemovalSummary
		v-else-if="props.dialog?.kind === 'raws' && props.rawRemoval !== null"
		:removal="props.rawRemoval"
		:folderSet="props.folderSet"
		:busy="props.busy"
		:progress="props.progress"
		:container="props.container"
		@toggle="emit('toggleKeepRaw', $event)"
		@cancel="emit('close')"
		@confirm="emit('confirm')" />
	<PermanentDeleteWarning
		v-else-if="props.dialog?.kind === 'permanent'"
		:files="props.dialog.files"
		:folderSet="props.folderSet"
		:busy="props.busy"
		:progress="props.progress"
		:permanentDelete="props.permanentDelete"
		:container="props.container"
		@cancel="emit('close')"
		@confirm="emit('confirm')" />
	<DeleteReport
		v-else-if="props.dialog?.kind === 'report'"
		:report="props.dialog.report"
		:skipped="props.dialog.skipped"
		:stopped="props.dialog.stopped"
		:folderSet="props.folderSet"
		:busy="props.busy"
		:progress="props.progress"
		:container="props.container"
		@close="emit('close')"
		@retry="emit('retry')"
		@reload="emit('reload')" />
</template>
