<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Preview } from '../preview-model.ts'

import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ClassBar from './ClassBar.vue'
import { includeFolderText, notScannedText, photosText, totalsText } from '../selection-folders-text.ts'

const props = defineProps<{
	preview: Preview
	openFolderId: number | null
	/** While the scan runs, only the folders it finished are listed (SELFOLDERS-002.14). */
	running: boolean
}>()

const emit = defineEmits<{
	/** Opens the folder's detail. */
	open: [folderId: number]
	/** Ticks or unticks the folder (SELFOLDERS-003.3). */
	included: [folderId: number, included: boolean]
}>()

const rows = computed(() => props.preview.folders.filter((row) => !props.running || row.folder.scanned))
</script>

<template>
	<section class="folder-list">
		<div class="folder-list__totals" data-totals>
			<p class="folder-list__line">
				{{ totalsText(props.preview.includedFolders, props.preview.photos) }}
			</p>
			<ClassBar :counts="props.preview.totals" />
		</div>
		<ul class="folder-list__rows">
			<li
				v-for="row in rows"
				:key="row.folder.folderId"
				class="folder-list__row"
				:class="{ 'folder-list__row--open': row.folder.folderId === props.openFolderId }"
				:data-folder="row.folder.path">
				<NcCheckboxRadioSwitch
					:modelValue="row.folder.included"
					:aria-label="includeFolderText(row.folder.name)"
					@update:modelValue="(value: boolean) => emit('included', row.folder.folderId, value)" />
				<button
					type="button"
					class="folder-list__open"
					:aria-current="row.folder.folderId === props.openFolderId ? 'true' : undefined"
					:disabled="!row.folder.scanned"
					@click="emit('open', row.folder.folderId)">
					<span class="folder-list__name">{{ row.folder.name }}</span>
					<span class="folder-list__count">{{ row.folder.scanned ? photosText(row.verdicts.length) : notScannedText() }}</span>
					<ClassBar v-if="row.folder.scanned && row.verdicts.length > 0" :counts="row.counts" />
				</button>
			</li>
		</ul>
	</section>
</template>

<style scoped>
.folder-list {
	display: grid;
	gap: 8px;
	min-width: 0;
}

.folder-list__line {
	margin: 0 0 4px;
	font-weight: 600;
}

.folder-list__rows {
	display: grid;
	gap: 6px;
	list-style: none;
	margin: 0;
	padding: 0;
}

.folder-list__row {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr);
	align-items: start;
	gap: 4px;
	padding: 6px 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
}

.folder-list__row--open {
	border-color: var(--color-primary-element);
	box-shadow: 0 0 0 1px var(--color-primary-element);
}

.folder-list__open {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: 2px 8px;
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 4px;
	border: none;
	background: none;
	color: inherit;
	text-align: start;
	cursor: pointer;
}

.folder-list__open:disabled {
	cursor: default;
}

.folder-list__open .class-bar {
	grid-column: 1 / -1;
}

.folder-list__name {
	overflow-wrap: anywhere;
	font-weight: 600;
}

.folder-list__count {
	color: var(--color-text-maxcontrast);
}
</style>
