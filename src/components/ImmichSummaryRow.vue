<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FilterSummary } from '../immich/immich-filter-text.ts'

import { computed } from 'vue'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	summary: FilterSummary
	/** The matching count, `null` while counting. */
	count: number | null
	/** Whether the row slid away while the grid scrolls down (IMMICH-007.6). */
	away: boolean
	/** The id of the sheet the row opens. */
	controls: string
	expanded: boolean
}>()

const emit = defineEmits<{
	open: []
}>()

const more = computed(() => props.summary.others.join(' · '))
const label = computed(() => t('honeycomb', 'Filters: {filters}', { filters: [props.summary.time, ...props.summary.others].join(' · ') }))
</script>

<template>
	<div class="immich-summary" :class="{ 'immich-summary--away': props.away }">
		<button
			type="button"
			class="immich-summary__open"
			:aria-label="label"
			:aria-controls="props.controls"
			:aria-expanded="props.expanded"
			v-bind="tip(label)"
			@click="emit('open')">
			<span class="immich-summary__time">{{ props.summary.time }}</span>
			<span class="immich-summary__more">{{ more === '' ? t('honeycomb', 'Filters') : more }}</span>
		</button>
		<span class="immich-summary__count">{{ props.count === null ? '' : n('honeycomb', '{count} photo', '{count} photos', props.count, { count: formatNumber(props.count) }) }}</span>
	</div>
</template>

<style scoped>
/* Lies over the grid's top, so hiding it moves no photo; the grid's start slot keeps its room. */
.immich-summary {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	z-index: 2;
	display: flex;
	align-items: center;
	gap: calc(1.5 * var(--default-grid-baseline));
	height: 44px;
	box-sizing: border-box;
	padding: 0 calc(2 * var(--default-grid-baseline)) 0 calc(3 * var(--default-grid-baseline));
	border-bottom: 1px solid var(--color-border);
	background: color-mix(in srgb, var(--color-main-background) 92%, transparent);
	transition: transform 180ms cubic-bezier(.3, 0, 1, 1);
}

.immich-summary--away {
	transform: translateY(-100%);
}

.immich-summary > .immich-summary__open {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: calc(1.5 * var(--default-grid-baseline));
	height: 44px;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 0;
	background: none;
	color: var(--color-main-text);
	text-align: start;
	cursor: pointer;
}

.immich-summary__time {
	flex: none;
	padding: 3px 10px;
	border-radius: 14px;
	background: var(--color-primary-element-light);
	font-size: 13px;
	font-weight: 600;
	white-space: nowrap;
}

.immich-summary__more {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.immich-summary__count {
	flex: none;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
	.immich-summary {
		transition: none;
	}
}
</style>
