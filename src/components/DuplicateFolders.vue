<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'

import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import FolderTree from './FolderTree.vue'
import { addPriorityFolder, movePriorityFolder, removePriorityFolder } from '../logic/duplicate-folders.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The folders whose copies are kept first, the first before the rest. */
	folders: readonly string[]
	listFolders: (path: string) => Promise<Folder[]>
}>()

const emit = defineEmits<{
	/** The folders after an add, a move or a remove, in their order. */
	update: [folders: string[]]
}>()

/** The folder chosen in the tree, not yet added. */
const chosen = ref<string | null>(null)

/** One folder is chosen at a time; pressing it again unchooses it. */
function onToggle(path: string) {
	chosen.value = chosen.value === path ? null : path
}

/** Adds the chosen folder at the end of the priority. */
function add() {
	if (chosen.value !== null) {
		emit('update', addPriorityFolder(props.folders, chosen.value))
		chosen.value = null
	}
}

/** Why a folder of the tree cannot be added, null when it can. */
function disabledNote(path: string): string | null {
	return props.folders.includes(path) ? t('honeycomb', 'Already in the list') : null
}
</script>

<template>
	<div class="duplicate-folders">
		<div class="duplicate-folders__tree">
			<FolderTree
				:ticked="chosen === null ? [] : [chosen]"
				single
				rootPicker
				:disabledNote="disabledNote"
				:listFolders="props.listFolders"
				@toggle="onToggle" />
		</div>
		<NcButton :disabled="chosen === null" @click="add">
			<template #icon>
				<AppIcon name="plus" />
			</template>
			{{ t('honeycomb', 'Add folder') }}
		</NcButton>
		<ol v-if="props.folders.length > 0" class="duplicate-folders__list" :aria-label="t('honeycomb', 'Preferred folders')">
			<li v-for="(folder, index) in props.folders" :key="folder" class="duplicate-folders__folder">
				<AppIcon name="folder" />
				<span class="duplicate-folders__name" translate="no">{{ folder }}</span>
				<NcButton
					variant="tertiary"
					:disabled="index === 0"
					:aria-label="t('honeycomb', 'Move {path} up', { path: folder }, undefined, PLAIN_TEXT)"
					@click="emit('update', movePriorityFolder(props.folders, folder, -1))">
					<template #icon>
						<AppIcon name="up" />
					</template>
				</NcButton>
				<NcButton
					variant="tertiary"
					:disabled="index === props.folders.length - 1"
					:aria-label="t('honeycomb', 'Move {path} down', { path: folder }, undefined, PLAIN_TEXT)"
					@click="emit('update', movePriorityFolder(props.folders, folder, 1))">
					<template #icon>
						<AppIcon name="down" />
					</template>
				</NcButton>
				<NcButton variant="tertiary" :aria-label="t('honeycomb', 'Remove {path}', { path: folder }, undefined, PLAIN_TEXT)" @click="emit('update', removePriorityFolder(props.folders, folder))">
					<template #icon>
						<AppIcon name="close" />
					</template>
				</NcButton>
			</li>
		</ol>
		<p v-else class="duplicate-folders__none">
			{{ t('honeycomb', 'No preferred folder yet.') }}
		</p>
	</div>
</template>

<style scoped>
.duplicate-folders {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: calc(3 * var(--default-grid-baseline));
	width: 100%;
}

.duplicate-folders__none {
	color: var(--color-text-maxcontrast);
}

.duplicate-folders__tree {
	overflow: auto;
	box-sizing: border-box;
	width: 100%;
	max-height: 50vh;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-container);
}

.duplicate-folders__list {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	width: 100%;
	margin: 0;
	padding: 0;
	list-style: none;
}

.duplicate-folders__folder {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
}

.duplicate-folders__name {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}
</style>
