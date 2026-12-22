<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'

import AppIcon from './AppIcon.vue'
import { modeProgressText, viewEntryName } from '../browse/view-text.ts'
import { BROWSE_VIEW, CULL_VIEW } from '../logic/browse-preset.ts'

const props = defineProps<{
	view: PageView
	/** The cull's progress, shown in *Cull* only. */
	progress: { readonly decided: number, readonly total: number } | null
}>()
</script>

<template>
	<span class="mode-label">
		<AppIcon :name="props.view === BROWSE_VIEW ? 'browse' : 'flag'" />
		<span class="mode-label__word">{{ viewEntryName(props.view) }}</span>
		<span v-if="props.view === CULL_VIEW && props.progress !== null" class="mode-label__progress">{{ ` ${modeProgressText(props.progress.decided, props.progress.total)}` }}</span>
	</span>
</template>

<style scoped>
.mode-label {
	display: inline-flex;
	flex: none;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-height: 28px;
	padding-inline: calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
	font-size: 14px;
	font-weight: bold;
	white-space: nowrap;
}

.mode-label__progress {
	font-weight: normal;
	font-variant-numeric: tabular-nums;
}
</style>
