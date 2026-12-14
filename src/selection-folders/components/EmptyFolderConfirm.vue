<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { emptyConfirmButton, emptyConfirmTitle } from '../selection-folders-move-text.ts'

const props = defineProps<{
	/** The empty folder's name. */
	name: string
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()
</script>

<template>
	<ConfirmDialog
		:title="emptyConfirmTitle(props.name)"
		:confirmLabel="emptyConfirmButton()"
		cancel
		danger
		focusCancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')" />
</template>
