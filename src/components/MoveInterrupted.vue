<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { MoveRecordFlow } from '../move/move-record-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import TrashFileList from './TrashFileList.vue'
import { moveFailureReason } from '../move/move-text.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	record: MoveRecordFlow
	/** The open folder set, which names the listed files' folders; null names none. */
	folderSet: FolderSet | null
}>()

/** Without an open folder set every row is unlisted, so the list names no folder. */
const NO_FOLDERS: FolderSet = { paths: [], subfolders: false }

const notice = computed(() => {
	const counts = props.record.notice.value
	return counts === null ? null : t('honeycomb', 'A move was interrupted: {moved} moved, {failed} failed, {notStarted} not started', { moved: formatNumber(counts.moved), failed: formatNumber(counts.failed), notStarted: formatNumber(counts.notStarted) })
})
const rows = computed(() => (props.record.report.value?.rows ?? []).map(({ fileId, file, result }) => {
	const reason = result === null ? t('honeycomb', 'Not finished when the page was left; reload the folder to see whether it moved') : moveFailureReason(result)
	return file === null || props.folderSet === null ? { fileId, reason } : { file, reason }
}))
const stats = computed(() => {
	const report = props.record.report.value
	const moved = report?.moved ?? 0
	const failed = report?.rows.filter(({ result }) => result !== null).length ?? 0
	return [
		{ value: formatNumber(moved), label: n('honeycomb', 'file moved', 'files moved', moved) },
		{ value: formatNumber(failed), label: t('honeycomb', 'failed') },
		{ value: formatNumber(rows.value.length - failed), label: t('honeycomb', 'not started') },
	]
})
</script>

<template>
	<NcNoteCard v-if="notice !== null" type="warning" class="move-interrupted">
		<p>{{ notice }}</p>
		<div class="move-interrupted__actions">
			<NcButton v-bind="tip(t('honeycomb', 'Show report'))" @click="props.record.showReport()">
				{{ t('honeycomb', 'Show report') }}
			</NcButton>
			<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Dismiss'))" @click="props.record.dismiss()">
				{{ t('honeycomb', 'Dismiss') }}
			</NcButton>
		</div>
	</NcNoteCard>
	<ConfirmDialog
		v-if="props.record.report.value !== null"
		:title="t('honeycomb', 'Move interrupted')"
		:confirmLabel="t('honeycomb', 'Close')"
		wide
		@confirm="props.record.closeReport()">
		<DeleteStats :stats="stats" />
		<TrashFileList :rows="rows" :folderSet="props.folderSet ?? NO_FOLDERS" :label="t('honeycomb', 'Files that did not move')" />
		<p>{{ t('honeycomb', 'Nothing continues the move; files that did not move stay where they were.') }}</p>
	</ConfirmDialog>
</template>

<style scoped>
.move-interrupted {
	margin: calc(var(--default-grid-baseline) * 2);
	/* Clears the navigation toggle in the content's top left corner. */
	margin-inline-start: var(--honeycomb-toggle-gutter);
}

.move-interrupted__actions {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 2);
	margin-top: calc(var(--default-grid-baseline) * 2);
}
</style>
