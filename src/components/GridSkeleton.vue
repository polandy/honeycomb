<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import RunProgress from './RunProgress.vue'
import { listingStepText } from '../folders/recent-text.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The tile's edge in CSS pixels. */
	tileSize: number
	/** The folders the open has listed of all, which shows the step and Stop (LISTING-003.30). */
	progress?: { done: number, total: number } | null
}>()

const emit = defineEmits<{
	/** The user pressed Stop. */
	stop: []
}>()

/** Enough tiles to fill a large screen at the smallest tile size; the rest is clipped. */
const TILES = 60
</script>

<template>
	<div
		class="grid-skeleton"
		:class="{ 'grid-skeleton--step': props.progress }"
		aria-busy="true"
		:style="{ '--grid-skeleton-size': `${props.tileSize}px` }">
		<RunProgress
			v-if="props.progress"
			class="grid-skeleton__step"
			:label="t('honeycomb', 'Listing photos')"
			state="running"
			:done="props.progress.done"
			:total="props.progress.total"
			unit="folders"
			:text="listingStepText(props.progress.done, props.progress.total)"
			stoppable
			@stop="emit('stop')" />
		<p v-else class="hidden-visually" role="status">
			{{ t('honeycomb', 'Loading photos…') }}
		</p>
		<div
			v-for="tile in TILES"
			:key="tile"
			class="grid-skeleton__tile skeleton-tile"
			aria-hidden="true" />
	</div>
</template>

<style src="../grid/skeleton-tile.css" />

<style scoped>
.grid-skeleton {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(var(--grid-skeleton-size), 1fr));
	grid-auto-rows: var(--grid-skeleton-size);
	gap: calc(2 * var(--default-grid-baseline));
	overflow: hidden;
	height: 100%;
	padding: 0 var(--default-grid-baseline);
}

.grid-skeleton--step {
	grid-template-rows: max-content;
}

.grid-skeleton__step {
	grid-column: 1 / -1;
	padding-block: var(--default-grid-baseline);
	padding-inline-start: var(--honeycomb-toggle-gutter);
	color: var(--color-text-maxcontrast);
}

.grid-skeleton__tile {
	border-radius: var(--border-radius-large);
}
</style>
