<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { WhatsNewPoint } from './whatsnew.ts'

import { headingOf, placeOf } from './news.ts'

const props = defineProps<{
	points: readonly WhatsNewPoint[]
	/** Shows the headings only. */
	brief?: boolean
}>()
</script>

<template>
	<ul class="whats-new-points" :class="{ 'whats-new-points--brief': props.brief }">
		<li v-for="point in props.points" :key="point.title">
			<strong>{{ headingOf(point) }}</strong>
			<span v-if="!props.brief" class="whats-new-points__text">
				{{ point.text }}
				<span v-if="placeOf(point) !== null" class="whats-new-points__place">{{ placeOf(point) }}</span>
			</span>
		</li>
	</ul>
</template>

<style scoped>
.whats-new-points {
	display: flex;
	flex-direction: column;
	gap: calc(3 * var(--default-grid-baseline));
	margin-block-start: calc(3 * var(--default-grid-baseline));
}

.whats-new-points--brief {
	gap: calc(2 * var(--default-grid-baseline));
}

.whats-new-points li {
	display: flex;
	flex-direction: column;
	padding-inline-start: calc(3 * var(--default-grid-baseline));
	border-inline-start: 2px solid var(--color-border-maxcontrast);
	overflow-wrap: anywhere;
}

.whats-new-points__text {
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
}

.whats-new-points__place {
	color: var(--color-main-text);
}
</style>
