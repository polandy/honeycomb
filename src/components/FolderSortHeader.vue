<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSort, SortDirection } from '../logic/folder-list.ts'

import { sortLabel } from '../folders/folders-text.ts'
import { chooseSort } from '../logic/folder-list.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** The list's header row from 720 px: Name, Progress and Size sort the list (FOLDERS-007.31). */
const sort = defineModel<FolderSort>('sort', { required: true })

const direction = defineModel<SortDirection>('direction', { required: true })

const COLUMNS: readonly FolderSort[] = ['name', 'progress', 'size']

/** The column's `aria-sort`: the direction of the active sort, else none. */
function ariaSort(column: FolderSort): SortDirection | 'none' {
	return column === sort.value ? direction.value : 'none'
}

/** The active column flips its direction; another starts in its default. */
function choose(column: FolderSort) {
	const next = chooseSort({ sort: sort.value, direction: direction.value }, column)
	sort.value = next.sort
	direction.value = next.direction
}
</script>

<template>
	<div class="folder-sort-header" role="table" :aria-label="t('honeycomb', 'Sort the folders')">
		<div class="folder-sort-header__row" role="row">
			<div
				v-for="column in COLUMNS"
				:key="column"
				:class="`folder-sort-header__${column}`"
				role="columnheader"
				:aria-sort="ariaSort(column)">
				<button
					type="button"
					class="folder-sort-header__button"
					v-bind="tip(sortLabel(column))"
					@click="choose(column)">
					{{ sortLabel(column) }}
					<span v-if="column === sort" aria-hidden="true">{{ direction === 'ascending' ? '↑' : '↓' }}</span>
				</button>
			</div>
		</div>
	</div>
</template>

<style scoped>
.folder-sort-header {
	display: none;
}

@media (min-width: 720px) {
	/* The row's columns, so each button sits over its column. */
	.folder-sort-header {
		/* The size column's width of folder-row.css. */
		--folder-size-width: 120px;

		display: block;
		padding: 0 calc(3 * var(--default-grid-baseline));
		border: 1px solid transparent;
	}

	.folder-sort-header__row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto var(--folder-size-width) calc(6 * var(--default-clickable-area));
		gap: calc(2 * var(--default-grid-baseline));
	}

	.folder-sort-header__progress {
		justify-self: end;
	}

	.folder-sort-header__size {
		justify-self: end;
	}
}

@media (min-width: 1200px) {
	.folder-sort-header {
		--folder-size-width: 150px;
	}
}

.folder-sort-header__button {
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: none;
	background: none;
	color: var(--color-text-maxcontrast);
	font-weight: bold;
	cursor: pointer;
}

.folder-sort-header [aria-sort="ascending"] .folder-sort-header__button,
.folder-sort-header [aria-sort="descending"] .folder-sort-header__button {
	color: var(--color-main-text);
}
</style>
