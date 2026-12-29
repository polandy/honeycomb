<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderMatch } from '../logic/search-query.ts'

import { computed, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { markedName, searchWords } from '../logic/search-query.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The text the results are for. */
	query: string
	folders: readonly FolderMatch[]
	/** The folder rows on screen: the first five until *Show all*. */
	shown: readonly FolderMatch[]
	/** Whether the field holds a text the results are not for yet. */
	stale: boolean
	/** The run ended with nothing found (SEARCH-002.4). */
	empty: boolean
	/** The name of the folder *This folder* searched, null for the library. */
	folderScope: string | null
	/** The photos found for the *Photos (n)* heading; null before a photo is found or the run starts (SEARCH-003.1). */
	photos?: number | null
	/** Whether the filters hide every photo found (SEARCH-003.15). */
	filteredOut?: boolean
}>(), { photos: null, filteredOut: false })

const emit = defineEmits<{
	open: [path: string]
	showAll: []
	searchLibrary: []
	clear: []
	/** *Show all found photos*: clears the filters (SEARCH-003.15). */
	showAllFound: []
	/** Up on the first row: the field takes the focus back (SEARCH-003.10). */
	up: []
}>()

const list = useTemplateRef<HTMLUListElement>('list')
// A v-for's ref array keeps no order, so the rows come from the list in document order.
const rows = () => [...(list.value?.querySelectorAll<HTMLButtonElement>('.search-results__folder') ?? [])]

/** Steps the focus from the row at `index` by `by`; Up off the first row goes back to the field. */
function stepRow(index: number, by: 1 | -1) {
	if (index + by < 0) {
		emit('up')
		return
	}
	rows()[Math.min(index + by, props.shown.length - 1)]?.focus()
}

defineExpose({
	/** Focuses the first folder row; false without one (SEARCH-003.10). */
	focusFirst() {
		const first = rows()[0]
		first?.focus()
		return first !== undefined
	},
})

const words = computed(() => searchWords(props.query))

/** Where a found folder lies: its parent's path, or the library for a root. */
const parentText = (match: FolderMatch) => t('honeycomb', 'in {parent}', { parent: match.parent ?? t('honeycomb', 'Library') }, undefined, PLAIN_TEXT)
const photosText = (count: number) => n('honeycomb', '{count} photo', '{count} photos', count, { count: formatNumber(count) }, PLAIN_TEXT)
</script>

<template>
	<section class="search-results" :class="{ 'search-results--stale': props.stale }" :aria-label="t('honeycomb', 'Search results')">
		<div v-if="props.empty" class="search-results__empty">
			<strong>{{ t('honeycomb', 'No photo or folder matches “{query}”', { query: props.query }, undefined, PLAIN_TEXT) }}</strong>
			<p>
				{{ props.folderScope === null
					? t('honeycomb', 'Search looks at folder names and file names. Check the spelling or use fewer letters.')
					: t('honeycomb', 'Search looks at folder names and file names inside “{name}”. Check the spelling or use fewer letters.', { name: props.folderScope }, undefined, PLAIN_TEXT) }}
			</p>
			<div class="search-results__empty-actions">
				<NcButton
					v-if="props.folderScope !== null"
					variant="primary"
					v-bind="tip(t('honeycomb', 'Search the whole library'))"
					@click="emit('searchLibrary')">
					{{ t('honeycomb', 'Search the whole library') }}
				</NcButton>
				<NcButton v-bind="tip(t('honeycomb', 'Clear search'))" @click="emit('clear')">
					{{ t('honeycomb', 'Clear search') }}
				</NcButton>
			</div>
		</div>
		<h2 v-else class="search-results__heading">
			{{ t('honeycomb', 'Folders ({count})', { count: formatNumber(props.folders.length) }, undefined, PLAIN_TEXT) }}
		</h2>
		<ul v-if="!props.empty" ref="list" class="search-results__folders">
			<li v-for="(match, index) in props.shown" :key="match.path">
				<button
					type="button"
					class="search-results__folder"
					:aria-label="t('honeycomb', 'Open {name} {parent}', { name: match.name, parent: parentText(match) }, undefined, PLAIN_TEXT)"
					v-bind="tip(t('honeycomb', 'Open {name} {parent}', { name: match.name, parent: parentText(match) }, undefined, PLAIN_TEXT))"
					@click="emit('open', match.path)"
					@keydown.down.prevent="stepRow(index, 1)"
					@keydown.up.prevent="stepRow(index, -1)">
					<AppIcon name="folder" />
					<span class="search-results__name"><template v-for="(part, i) in markedName(match.name, words)" :key="i"><mark v-if="part.marked">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
					<span class="search-results__parent">{{ parentText(match) }}</span>
					<span class="search-results__count">{{ photosText(match.photos) }}</span>
					<span class="search-results__open">{{ t('honeycomb', 'Open') }}<AppIcon name="chevronRight" /></span>
				</button>
			</li>
		</ul>
		<button
			v-if="props.shown.length < props.folders.length"
			type="button"
			class="search-results__all"
			v-bind="tip(n('honeycomb', 'Show all {count} folder', 'Show all {count} folders', props.folders.length, { count: formatNumber(props.folders.length) }, PLAIN_TEXT))"
			@click="emit('showAll')">
			{{ n('honeycomb', 'Show all {count} folder', 'Show all {count} folders', props.folders.length, { count: formatNumber(props.folders.length) }, PLAIN_TEXT) }}
		</button>
		<h2 v-if="!props.empty && props.photos !== null" class="search-results__heading search-results__heading--photos">
			{{ t('honeycomb', 'Photos ({count})', { count: formatNumber(props.photos) }, undefined, PLAIN_TEXT) }}
		</h2>
		<div v-if="props.filteredOut" class="search-results__empty search-results__filtered-out">
			<p>{{ t('honeycomb', 'No found photo passes the filter.') }}</p>
			<div class="search-results__empty-actions">
				<NcButton v-bind="tip(t('honeycomb', 'Show all found photos'))" @click="emit('showAllFound')">
					{{ t('honeycomb', 'Show all found photos') }}
				</NcButton>
			</div>
		</div>
	</section>
</template>

<style scoped>
.search-results {
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
}

.search-results--stale {
	opacity: 0.6;
}

.search-results__empty {
	padding: calc(4 * var(--default-grid-baseline)) calc(2 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
	text-align: center;
}

.search-results__empty strong {
	color: var(--color-main-text);
	font-size: 16px;
}

.search-results__empty p {
	margin: var(--default-grid-baseline) 0 0;
}

.search-results__empty-actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: calc(2 * var(--default-grid-baseline));
	margin-top: calc(3 * var(--default-grid-baseline));
}

.search-results__heading {
	margin: 0 0 var(--default-grid-baseline);
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-weight: 600;
}

.search-results__heading--photos {
	margin-top: calc(3 * var(--default-grid-baseline));
}

.search-results__folders {
	margin: 0;
	padding: 0;
	list-style: none;
}

.search-results__folder {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	width: 100%;
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: none;
	border-bottom: 1px solid var(--color-border);
	border-radius: 0;
	background: transparent;
	color: var(--color-main-text);
	text-align: start;
	cursor: pointer;
}

.search-results__folder:hover {
	background: var(--color-background-hover);
}

.search-results__folder:focus-visible,
.search-results__all:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.search-results__name {
	overflow: hidden;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.search-results__name mark {
	background: var(--color-primary-element-light);
	color: inherit;
}

.search-results__parent {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.search-results__count {
	flex: none;
	color: var(--color-text-maxcontrast);
}

.search-results__open {
	display: inline-flex;
	flex: none;
	align-items: center;
	color: var(--color-primary-element);
}

.search-results__all {
	margin: var(--default-grid-baseline) 0 0;
	padding: 0 calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
	border: none;
	background: transparent;
	color: var(--color-primary-element);
	cursor: pointer;
}

/* A phone puts the parent below the name; count and Open stay at the end. */
@media (max-width: 599px) {
	.search-results__folder {
		flex-wrap: wrap;
		row-gap: 0;
		padding-block: var(--default-grid-baseline);
	}

	.search-results__name {
		flex: 1;
		min-width: 0;
	}

	.search-results__parent {
		order: 1;
		flex-basis: 100%;
	}
}
</style>
