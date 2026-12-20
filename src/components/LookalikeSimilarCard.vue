<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import PathText from './PathText.vue'

const props = defineProps<{
	name: string
	folder: string
	/** How close it is and when, in words, or *This photo* for the shown one. */
	line: string
	/** Its marks in words: *Series*, a lock, a done folder. */
	marks: readonly string[]
	preview: string
}>()

/** The card's name: everything it shows, in words (LOUPE-005.9). */
const label = computed(() => [props.name, props.folder, props.line, ...props.marks].join(', '))
</script>

<template>
	<li class="lookalike-card" :aria-label="label">
		<img
			class="lookalike-card__photo"
			:src="props.preview"
			alt=""
			loading="lazy">
		<span class="lookalike-card__name">{{ props.name }}</span>
		<PathText class="lookalike-card__folder" :path="props.folder" />
		<span class="lookalike-card__line">{{ props.line }}</span>
		<span v-if="props.marks.length > 0" class="lookalike-card__marks">
			<span v-for="mark in props.marks" :key="mark" class="lookalike-card__mark">{{ mark }}</span>
		</span>
	</li>
</template>

<style scoped>
/* The look of the series compare's card (SeriesCompareCard), read only. */
.lookalike-card {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	padding: 4px;
	border: 2px solid transparent;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	list-style: none;
	overflow-wrap: anywhere;
}

.lookalike-card:focus-visible {
	border-color: var(--color-primary-element);
	outline: none;
}

.lookalike-card__photo {
	display: block;
	width: 100%;
	aspect-ratio: 3 / 2;
	object-fit: contain;
	border-radius: var(--border-radius-element);
}

.lookalike-card__name {
	font-weight: bold;
}

.lookalike-card__folder,
.lookalike-card__line {
	color: var(--color-text-maxcontrast);
}

.lookalike-card__marks {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.lookalike-card__mark {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-pill);
}
</style>
