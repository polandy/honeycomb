<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{
	/** The step's place in the move dialog, from 1. */
	number: number
	title: string
}>()
</script>

<template>
	<section class="move-step" :aria-label="props.title">
		<h3 class="move-step__title">
			<span class="move-step__number" aria-hidden="true">{{ props.number }}</span>{{ props.title }}
		</h3>
		<slot />
	</section>
</template>

<style scoped>
.move-step {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
	min-width: 0;
}

.move-step__title {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0;
	font-size: 1em;
	font-weight: bold;
}

.move-step__number {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: calc(var(--default-grid-baseline) * 6);
	height: calc(var(--default-grid-baseline) * 6);
	border-radius: 50%;
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 0.85em;
}
</style>
