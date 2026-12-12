<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeStatus } from '../loupe/loupe-status.ts'

import { t } from '../shared/l10n.ts'

const props = defineProps<{
	status: LoupeStatus | null
}>()

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
	<div
		class="loupe-status-line"
		:class="{ 'loupe-status-line--failed': props.status?.failed }"
		role="status"
		aria-live="polite">
		<template v-if="props.status !== null">
			<span class="loupe-status-line__text">{{ props.status.text }}</span>
			<button v-if="props.status.failed"
				type="button"
				class="loupe-status-line__retry"
				@click="emit('retry')">
				{{ t('honeycomb', 'Try again') }}
			</button>
		</template>
	</div>
</template>

<style scoped>
/* A fixed height, so a message never moves the photo or the controls (LOUPE-002.27). */
.loupe-status-line {
	display: flex;
	flex: none;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	box-sizing: border-box;
	height: var(--loupe-status-height, 28px);
	padding: 0 calc(3 * var(--default-grid-baseline));
	overflow: hidden;
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	white-space: nowrap;
}

.loupe-status-line__text {
	overflow: hidden;
	text-overflow: ellipsis;
}

.loupe-status-line--failed {
	color: var(--color-error-text);
	font-weight: bold;
}

.loupe-status-line__retry {
	min-height: 28px;
	margin: 0;
	padding: 0 4px;
	border: 0;
	background: none;
	color: inherit;
	text-decoration: underline;
	cursor: pointer;
}
</style>
