<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderState } from '../folder-state.ts'
import type { Preview } from '../preview-model.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ClassBar from './ClassBar.vue'
import FolderPlace from './FolderPlace.vue'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { folderPlace } from '../folder-place.ts'
import { removeEmptyFolderText, resolvedStateText } from '../selection-folders-move-text.ts'
import { nothingToTrashStateText } from '../selection-folders-step-text.ts'
import { includeFolderText, notScannedText, photosText, totalsText } from '../selection-folders-text.ts'

const props = defineProps<{
	preview: Preview
	openFolderId: number | null
	/** While the scan runs, only the folders it finished are listed (SELFOLDERS-002.14). */
	running: boolean
	/** What each folder row says besides its photos (SELFOLDERS-006.6). */
	states?: ReadonlyMap<number, FolderState>
	/** Only these folders are listed (*Show what stayed*); null lists them all. */
	only?: ReadonlySet<number> | null
	/** *Remove empty folder…* is offered; the admin's switch turns it off (SELFOLDERS-006.9). */
	canRemove?: boolean
}>()

const emit = defineEmits<{
	/** Opens the folder's detail. */
	open: [folderId: number]
	/** Ticks or unticks the folder (SELFOLDERS-003.3). */
	included: [folderId: number, included: boolean]
	/** Asks to move the empty folder to the trash bin (SELFOLDERS-006.8). */
	removeEmpty: [folderId: number]
}>()

const rows = computed(() => props.preview.folders.filter((row) => (!props.running || row.folder.scanned) && (props.only === null || props.only === undefined || props.only.has(row.folder.folderId))))

/** What a row says once its folder is done with step 2, by folder id (SELFOLDERS-006.6, 006.10). */
const doneRows = computed(() => {
	const texts = new Map<number, { text: string, empty: boolean }>()
	for (const [folderId, state] of props.states ?? []) {
		if ('left' in state) {
			texts.set(folderId, { text: state.kind === 'resolved' ? resolvedStateText(state.at, state.left) : nothingToTrashStateText(state.left), empty: state.empty })
		}
	}
	return texts
})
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
					:aria-label="includeFolderText(folderPlace(row.folder.path).full)"
					v-bind="tip(includeFolderText(folderPlace(row.folder.path).full))"
					@update:modelValue="(value: boolean) => emit('included', row.folder.folderId, value)" />
				<button
					type="button"
					class="folder-list__open"
					:aria-current="row.folder.folderId === props.openFolderId ? 'true' : undefined"
					v-bind="blockedTip(folderPlace(row.folder.path).full, row.folder.scanned ? null : notScannedText())"
					@click="emit('open', row.folder.folderId)">
					<FolderPlace class="folder-list__name" :path="row.folder.path" />
					<span class="folder-list__count">{{ row.folder.scanned ? photosText(row.verdicts.length) : notScannedText() }}</span>
					<ClassBar v-if="row.folder.scanned && row.verdicts.length > 0" :counts="row.counts" />
				</button>
				<template v-if="doneRows.has(row.folder.folderId)">
					<span class="folder-list__state" data-folder-state>{{ doneRows.get(row.folder.folderId)!.text }}</span>
					<NcButton
						v-if="doneRows.get(row.folder.folderId)!.empty && props.canRemove"
						class="folder-list__remove"
						variant="tertiary"
						v-bind="tip(removeEmptyFolderText())"
						@click="emit('removeEmpty', row.folder.folderId)">
						{{ removeEmptyFolderText() }}
					</NcButton>
				</template>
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

.folder-list__open .class-bar {
	grid-column: 1 / -1;
}

.folder-list__name {
	font-weight: 600;
}

.folder-list__state,
.folder-list__remove {
	grid-column: 2;
}

.folder-list__state {
	padding-inline: 4px;
	color: var(--color-text-maxcontrast);
}

.folder-list__count {
	color: var(--color-text-maxcontrast);
}
</style>
