<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'

import AppIcon from './AppIcon.vue'
import TextRoom from './TextRoom.vue'
import { modeHintText, modeProgressText, viewEntryName } from '../browse/view-text.ts'
import { BROWSE_VIEW, CULL_VIEW } from '../logic/browse-preset.ts'
import { tapTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	view: PageView
	/** The cull's progress, shown in *Cull* only. */
	progress: { readonly decided: number, readonly total: number } | null
}>()
</script>

<template>
	<span class="mode-label" tabindex="0" v-bind="tapTip(modeHintText(props.view, props.progress))">
		<AppIcon :name="props.view === BROWSE_VIEW ? 'browse' : 'flag'" />
		<span class="mode-label__word">{{ viewEntryName(props.view) }}</span>
		<span v-if="props.view === CULL_VIEW && props.progress !== null" class="mode-label__progress">{{ ` ${modeProgressText(props.progress.decided, props.progress.total)}` }}<TextRoom :text="modeProgressText(props.progress.total, props.progress.total)" /></span>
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
	position: relative;
	cursor: help;
}

/* The bubble opens on a tap, so the target is 44 px high. */
.mode-label::after {
	content: '';
	position: absolute;
	inset: -8px 0;
}

.mode-label:focus-visible {
	outline: 2px solid currentColor;
	outline-offset: 2px;
}

.mode-label__progress {
	font-weight: normal;
	font-variant-numeric: tabular-nums;
}

/* A row under 1060 px (toolbar or loupe title row) has the icon alone; the words stay for a screen reader (BROWSE-002.18). */
@container (max-width: 1059px) {
	.mode-label {
		box-sizing: border-box;
		justify-content: center;
		width: 34px;
		padding: 0;
	}

	.mode-label :deep(.app-icon) {
		width: 18px;
		height: 18px;
	}

	.mode-label__word,
	.mode-label__progress {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
}
</style>
