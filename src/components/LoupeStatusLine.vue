<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeStatus } from '../loupe/loupe-status.ts'

import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	status: LoupeStatus | null
}>()

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
	<div class="loupe-status-line" role="status" aria-live="polite">
		<p
			v-if="props.status !== null"
			class="loupe-status-line__pill"
			:class="{ 'loupe-status-line__pill--failed': props.status.failed }">
			<span class="loupe-status-line__text">{{ props.status.text }}</span>
			<button
				v-if="props.status.failed"
				type="button"
				class="loupe-status-line__retry"
				v-bind="tip(t('honeycomb', 'Try again'))"
				@click="emit('retry')">
				{{ t('honeycomb', 'Try again') }}
			</button>
		</p>
	</div>
</template>

<style scoped>
/* A pill over the photo's top edge that takes no height, so a message never moves the photo or a control (LOUPE-002.26). */
.loupe-status-line {
	position: absolute;
	z-index: 2;
	top: calc(2 * var(--default-grid-baseline));
	inset-inline: 0;
	display: flex;
	justify-content: center;
	padding-inline: var(--default-grid-baseline);
	pointer-events: none;
}

.loupe-status-line__pill {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	box-sizing: border-box;
	max-width: 100%;
	height: 28px;
	margin: 0;
	padding: 0 calc(3 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--honeycomb-photo-shade);
	color: #fff;
	font-size: 13px;
	white-space: nowrap;
	pointer-events: auto;
}

.loupe-status-line__text {
	overflow: hidden;
	text-overflow: ellipsis;
}

.loupe-status-line__pill--failed {
	color: var(--color-error-text);
	font-weight: bold;
}

.loupe-status-line__retry {
	position: relative;
	flex: none;
	min-height: 28px;
	margin: 0;
	padding: 0 4px;
	border: 0;
	background: none;
	color: #fff;
	text-decoration: underline;
	cursor: pointer;
}

/* On touch *Try again* takes taps over 44 px without growing the pill. */
@media (pointer: coarse) {
	.loupe-status-line__retry::after {
		position: absolute;
		inset: -8px 0;
		content: '';
	}
}
</style>
