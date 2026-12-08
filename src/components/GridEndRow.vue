<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	folder: string
	next: string
}>()

const emit = defineEmits<{
	next: []
}>()
</script>

<template>
	<div class="grid-end-row">
		<span>{{ t('honeycomb', 'End of {folder}', { folder: props.folder }) }}</span>
		<NcButton @click="emit('next')">
			{{ t('honeycomb', 'Next folder: {folder} ›', { folder: props.next }) }}
			<kbd>{{ keyCap('next-folder') }}</kbd>
		</NcButton>
	</div>
</template>

<style scoped>
.grid-end-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: calc(var(--default-grid-baseline) * 3) var(--default-grid-baseline);
	padding: calc(var(--default-grid-baseline) * 3);
	border: 1px dashed var(--color-border-dark);
	border-radius: var(--border-radius-large);
	color: var(--color-text-maxcontrast);
}
</style>
