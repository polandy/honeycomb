<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { SkippedPicture } from '../logic/fresh-check.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { TrashReport } from '../logic/trash-report.ts'
import type { StoppedRun } from '../trash/delete-flow.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import TrashFileList from './TrashFileList.vue'
import { filesOf } from '../logic/delete-summary.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { failedAndUnsent, failureReason, runningText, skipReason } from '../trash/trash-text.ts'

const props = defineProps<{
	report: TrashReport
	/** The photos a delete by decision skipped, and why. */
	skipped: readonly SkippedPicture[]
	folderSet: FolderSet
	/** Whether a retry runs. */
	busy: boolean
	/** How many photos the running delete has sent. */
	progress?: SendProgress | null | undefined
	/** How far a stopped run got, which titles the report and offers the rest. */
	stopped?: StoppedRun | undefined
}>()

const emit = defineEmits<{
	close: []
	retry: []
	reload: []
}>()

const rows = computed(() => props.report.failed.map(({ file, result }) => ({ file, reason: failureReason(result) })))
const skippedRows = computed(() => props.skipped.flatMap(({ picture, reason }) => filesOf(picture).slice(0, 1).map((file) => ({ file, reason: skipReason(reason) }))))
const failed = computed(() => props.report.failed.length > 0)
const timedOut = computed(() => props.report.failed.some(({ result }) => result === 'noAnswer'))
const counts = computed(() => failedAndUnsent(props.report.failed))
const remaining = computed(() => (props.stopped === undefined ? 0 : props.stopped.total - props.stopped.moved))
const title = computed(() => {
	if (props.stopped !== undefined) {
		return t('honeycomb', 'Stopped after {moved} of {total}', { moved: formatNumber(props.stopped.moved), total: formatNumber(props.stopped.total) }, undefined, PLAIN_TEXT)
	}
	return failed.value ? t('honeycomb', 'Deletion finished with errors') : t('honeycomb', 'Some photos were skipped')
})
const confirmLabel = computed(() => {
	if (timedOut.value) {
		return t('honeycomb', 'Reload folder')
	}
	return props.stopped === undefined ? t('honeycomb', 'Try again') : t('honeycomb', 'Move the remaining {count}', { count: formatNumber(remaining.value) }, undefined, PLAIN_TEXT)
})
const stats = computed(() => [
	{ value: formatNumber(props.report.trashed.length), label: n('honeycomb', 'file moved to trash', 'files moved to trash', props.report.trashed.length) },
	...(props.report.deleted.length > 0 ? [{ value: formatNumber(props.report.deleted.length), label: n('honeycomb', 'file deleted permanently', 'files deleted permanently', props.report.deleted.length) }] : []),
	{ value: formatNumber(counts.value.failed), label: t('honeycomb', 'failed') },
	...(counts.value.unsent > 0 ? [{ value: formatNumber(counts.value.unsent), label: t('honeycomb', 'not sent') }] : []),
	...(props.skipped.length > 0 ? [{ value: formatNumber(props.skipped.length), label: n('honeycomb', 'photo skipped', 'photos skipped', props.skipped.length) }] : []),
])
</script>

<template>
	<ConfirmDialog
		:title="title"
		:confirmLabel="props.busy ? runningText(props.progress) : confirmLabel"
		:progress="props.progress"
		:confirmBlocked="props.busy ? t('honeycomb', 'Still running') : failed ? null : t('honeycomb', 'No file failed')"
		:cancelLabel="t('honeycomb', 'Close')"
		cancel
		wide
		@cancel="emit('close')"
		@confirm="timedOut ? emit('reload') : emit('retry')">
		<DeleteStats :stats="stats" />
		<TrashFileList
			v-if="failed"
			:rows="rows"
			:folderSet="props.folderSet"
			:label="t('honeycomb', 'Files that failed')" />
		<p v-if="timedOut">
			{{ t('honeycomb', 'The server did not answer in time. The files marked failed may already be in the trash bin: reload the folder to see what is left.') }}
		</p>
		<p v-if="failed">
			{{ t('honeycomb', 'The failed files stay in the grid (the item now shows as a single). Everything else is in the Nextcloud trash bin and can be restored from there.') }}
		</p>
		<TrashFileList
			v-if="props.skipped.length > 0"
			:rows="skippedRows"
			:folderSet="props.folderSet"
			:label="t('honeycomb', 'Photos skipped')" />
		<p v-if="props.skipped.length > 0">
			{{ t('honeycomb', 'A skipped photo stays in the grid because a sidecar changed or does not say what this delete needs. Reload the folder to see its current state.') }}
		</p>
	</ConfirmDialog>
</template>
