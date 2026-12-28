<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderFilter, FolderSort, SortDirection } from '../logic/folder-list.ts'

import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { DASH, directionLabel, filterLabel, sortLabel } from '../folders/folders-text.ts'
import { chooseSort, defaultDirection, FOLDER_FILTERS, FOLDER_SORTS } from '../logic/folder-list.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const filter = defineModel<FolderFilter>('filter', { required: true })

const sort = defineModel<FolderSort>('sort', { required: true })

const direction = defineModel<SortDirection>('direction', { required: true })

const props = defineProps<{
	/** How many rows each filter keeps. */
	counts: Record<FolderFilter, number>
	/** False while the counts are not final; the chips show dashes. */
	settled?: boolean
	/** The chip *Hide done*: on or off, and locked under *Suggested* and *New photos* (FOLDERS-002.15). */
	hideDone: { on: boolean, locked: boolean }
	/** Whether *RAWs to decide* may show: off while an admin protects the originals (FOLDERS-007.34). */
	raws?: boolean
}>()

const emit = defineEmits<{ 'update:hideDone': [on: boolean] }>()

/** *RAWs to decide* shows only while it keeps a folder, and stays while chosen until the list says otherwise. */
const filters = computed(() => FOLDER_FILTERS.filter((each) => each !== FOLDER_FILTERS.at(-1) || (props.raws === true && props.counts.raws > 0)))

/** The direction button's text, a dash for a sort without a direction (FOLDERS-002.11). */
const directionText = computed(() => directionLabel(sort.value, direction.value) ?? DASH)
const fixed = computed(() => defaultDirection(sort.value) === null)

/** A sort from the menu starts in its default direction. */
function chooseFromMenu(chosen: FolderSort) {
	sort.value = chosen
	direction.value = defaultDirection(chosen) ?? 'ascending'
}

/** Flips the direction of *Name*, *Size* and *Progress*. */
function flip() {
	direction.value = chooseSort({ sort: sort.value, direction: direction.value }, sort.value).direction
}
</script>

<template>
	<div class="folder-filters">
		<div class="filter-bar__group" role="group" :aria-label="t('honeycomb', 'Filter')">
			<span class="filter-bar__label" aria-hidden="true">{{ t('honeycomb', 'Filter') }}</span>
			<div class="filter-bar__chips">
				<button
					v-for="each in filters"
					:key="each"
					type="button"
					class="filter-bar__chip"
					:aria-pressed="filter === each"
					v-bind="tip(filterLabel(each))"
					@click="filter = each">
					{{ filterLabel(each) }}
					<span class="folder-filters__count" translate="no">{{ props.settled === false ? DASH : formatNumber(props.counts[each]) }}</span>
				</button>
				<button
					type="button"
					class="filter-bar__chip folder-filters__hide-done"
					:aria-pressed="props.hideDone.on"
					v-bind="blockedTip(t('honeycomb', 'Hide done'), props.hideDone.locked ? t('honeycomb', 'The chosen filter sets it') : null)"
					@click="emit('update:hideDone', !props.hideDone.on)">
					<AppIcon v-if="props.hideDone.on" name="check" />
					{{ t('honeycomb', 'Hide done') }}
				</button>
			</div>
		</div>
		<div v-if="filter !== 'all'" class="folder-filters__sort">
			<label class="folder-filters__sort-label">
				<span>{{ t('honeycomb', 'Sort') }}</span>
				<select :value="sort" v-bind="tip(t('honeycomb', 'Sort'))" @change="chooseFromMenu(($event.target as HTMLSelectElement).value as FolderSort)">
					<option v-for="each in FOLDER_SORTS" :key="each" :value="each">{{ sortLabel(each) }}</option>
				</select>
			</label>
			<button
				type="button"
				class="folder-filters__direction"
				:aria-label="t('honeycomb', 'Sort direction: {direction}', { direction: directionText })"
				v-bind="blockedTip(t('honeycomb', 'Sort direction'), fixed ? t('honeycomb', 'This sort has one direction') : null)"
				@click="flip">
				<span v-if="!fixed" aria-hidden="true">{{ direction === 'ascending' ? '↑' : '↓' }}</span>
				{{ directionText }}
			</button>
		</div>
	</div>
</template>

<style scoped src="./filter-bar.css" />

<style scoped>
.folder-filters {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.folder-filters__count {
	margin-inline-start: var(--default-grid-baseline);
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
}

.filter-bar__chip[aria-pressed="true"] .folder-filters__count {
	color: inherit;
}

.folder-filters__hide-done {
	margin-inline-start: calc(2 * var(--default-grid-baseline));
}

.folder-filters__sort {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	margin-inline-start: auto;
	color: var(--color-text-maxcontrast);
}

.folder-filters__sort-label {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
}

.folder-filters__direction {
	min-height: var(--default-clickable-area);
	margin: 0;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.folder-filters__sort select {
	min-height: var(--default-clickable-area);
	margin: 0;
}
</style>
