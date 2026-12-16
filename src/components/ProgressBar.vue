<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
	/** The bar's accessible name. */
	label: string
	value?: number
	max?: number
	/** The counts in words, e.g. "12 of 340 photos" (APP-005.3). */
	valueText?: string | undefined
	/** No total yet: no value, a moving stripe. */
	indeterminate?: boolean
	size?: 'small' | 'full'
}>(), { value: 0, max: 0, indeterminate: false, size: 'small', valueText: undefined })

const percent = computed(() => (props.max > 0 ? Math.round(100 * props.value / props.max) : 0))
</script>

<template>
	<div
		class="progress-bar"
		:class="{ 'progress-bar--full': props.size === 'full', 'progress-bar--indeterminate': props.indeterminate }"
		role="progressbar"
		:aria-label="props.label"
		aria-valuemin="0"
		:aria-valuemax="props.indeterminate ? undefined : props.max"
		:aria-valuenow="props.indeterminate ? undefined : props.value"
		:aria-valuetext="props.valueText">
		<span class="progress-bar__done" :style="props.indeterminate ? undefined : { width: `${percent}%` }" />
	</div>
</template>

<style scoped>
.progress-bar {
	overflow: hidden;
	width: 80px;
	height: 4px;
	border-radius: 2px;
	background: var(--color-background-darker);
}

.progress-bar__done {
	display: block;
	height: 100%;
	background: var(--color-primary-element);
}

.progress-bar--full {
	width: 100%;
	min-width: 160px;
	height: 6px;
	border-radius: 3px;
}

.progress-bar--indeterminate .progress-bar__done {
	width: 30%;
	animation: progress-bar-stripe 1.2s ease-in-out infinite alternate;
}

@keyframes progress-bar-stripe {
	from {
		transform: translateX(0);
	}

	to {
		transform: translateX(233%);
	}
}

/* A still stripe still says "working" without motion. */
@media (prefers-reduced-motion: reduce) {
	.progress-bar--indeterminate .progress-bar__done {
		animation: none;
		transform: translateX(117%);
	}
}
</style>
