<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import ConfirmDialog from './ConfirmDialog.vue'
import { t } from '../shared/l10n.ts'

defineProps<{
	/** Whether a write of a folder switch failed, rather than one still being saved (XMP-008.26). */
	failed?: boolean
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()
</script>

<template>
	<ConfirmDialog
		:title="t('honeycomb', 'Leave with unsaved decisions?')"
		:confirmLabel="t('honeycomb', 'Leave')"
		cancel
		focusCancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')">
		<p v-if="failed">
			{{ t('honeycomb', 'Some decisions could not be saved and were taken back.') }}
		</p>
		<p v-else>
			{{ t('honeycomb', 'Some decisions are still being saved. They finish saving when you leave, but a failed save is taken back.') }}
		</p>
	</ConfirmDialog>
</template>
