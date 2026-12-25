<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { UnkeptFile } from '../logic/trash-report.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import TrashFileList from './TrashFileList.vue'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { unkeptReason } from '../trash/trash-text.ts'

const props = withDefaults(defineProps<{
	/** The files the trash bin would not keep, and why. */
	files: readonly UnkeptFile[]
	folderSet: FolderSet
	/** Whether the delete for good runs. */
	busy: boolean
	/** How many photos the running delete has sent. */
	progress?: SendProgress | null | undefined
	/** Where the dialog opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
	/** Whether the delete for good may be offered; false lists the files and says an admin turned it off. */
	permanentDelete?: boolean
}>(), { permanentDelete: true, progress: undefined, container: undefined })

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()

const rows = computed(() => props.files.map(({ file, result }) => ({ file, reason: unkeptReason(result) })))
const allowed = computed(() => props.permanentDelete)
const title = computed(() => (allowed.value
	? n('honeycomb', '{count} file will be deleted permanently', '{count} files will be deleted permanently', props.files.length, { count: formatNumber(props.files.length) }, PLAIN_TEXT)
	: n('honeycomb', '{count} file cannot be deleted', '{count} files cannot be deleted', props.files.length, { count: formatNumber(props.files.length) }, PLAIN_TEXT)))
</script>

<template>
	<ConfirmDialog
		:title="title"
		:confirmLabel="allowed ? (props.busy ? t('honeycomb', 'Deleting permanently…') : t('honeycomb', 'Delete permanently')) : t('honeycomb', 'Close')"
		:confirmBlocked="props.busy ? t('honeycomb', 'Still running') : null"
		:progress="props.progress"
		:container="props.container"
		:cancel="allowed"
		:danger="allowed"
		:focusCancel="allowed"
		wide
		@cancel="emit('cancel')"
		@confirm="allowed ? emit('confirm') : emit('cancel')">
		<p v-if="allowed">
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files. Deleted, they cannot be restored.') }}
		</p>
		<p v-else>
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files.') }} {{ t('honeycomb', 'Permanent deletion is turned off by the administrator.') }}
		</p>
		<TrashFileList
			:rows="rows"
			:folderSet="props.folderSet"
			:label="t('honeycomb', 'Files to delete permanently')" />
	</ConfirmDialog>
</template>
