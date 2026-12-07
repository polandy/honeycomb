<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import { sizeShare } from '../logic/folder-list.ts'
import { formatFileSize } from '../shared/l10n.ts'

/** A row's size with a bar against the largest listed folder (FOLDERS-002.12). */
const props = defineProps<{
	bytes: number
	/** The largest listed folder's bytes, the bar's full width. */
	largest: number
}>()

const width = computed(() => `${sizeShare(props.bytes, props.largest)}%`)
</script>

<template>
	<div class="folder-size">
		<span class="folder-size__value" translate="no">{{ formatFileSize(props.bytes) }}</span>
		<span class="folder-size__track" aria-hidden="true">
			<span class="folder-size__bar" :style="{ width }" />
		</span>
	</div>
</template>

<style scoped>
.folder-size {
	display: grid;
	justify-items: end;
	gap: var(--default-grid-baseline);
	min-width: 0;
}

.folder-size__value {
	font-size: 16px;
	font-variant-numeric: tabular-nums;
	font-weight: bold;
	white-space: nowrap;
}

.folder-size__track {
	display: flex;
	justify-content: flex-end;
	overflow: hidden;
	width: 100%;
	height: 4px;
	border-radius: 2px;
	background: var(--color-background-darker);
}

.folder-size__bar {
	border-radius: 2px;
	/* The strong warning colour; the plain one is a pale background from Nextcloud 31. */
	background: var(--color-element-warning, var(--color-warning));
}
</style>
