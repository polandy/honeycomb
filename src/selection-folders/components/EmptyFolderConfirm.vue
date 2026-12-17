<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { folderPlace } from '../folder-place.ts'
import { emptyConfirmButton, emptyConfirmTitle } from '../selection-folders-move-text.ts'

const props = defineProps<{
	/** The empty folder's path, which the title names from the user root (SELFOLDERS-001.10). */
	path: string
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()
</script>

<template>
	<ConfirmDialog
		:title="emptyConfirmTitle(folderPlace(props.path).full)"
		:confirmLabel="emptyConfirmButton()"
		cancel
		danger
		focusCancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')" />
</template>
