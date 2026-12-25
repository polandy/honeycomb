<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, onMounted, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import FolderTree from '../components/FolderTree.vue'
import NewFolder from '../components/NewFolder.vue'
import { ROOT } from '../logic/folder-tree.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The export whose folder is chosen. */
	exporting: Pick<ReturnType<typeof useExport>, 'folder' | 'folders' | 'setFolder'>
}>()

const SLASH = '/'
const { folder, folders, setFolder } = props.exporting
const root = useTemplateRef<HTMLElement>('pickerRoot')
const tree = useTemplateRef<InstanceType<typeof FolderTree>>('exportFolderTree')
/** The chosen folder as the tree names it, which has an empty path for the root. */
const chosen = computed(() => (folder.value === SLASH ? ROOT : folder.value))

/** Shows the folder just created and takes it. */
async function onCreated({ parent, path }: { parent: string, path: string }) {
	await tree.value?.reveal(parent)
	setFolder(path)
}

onMounted(() => root.value?.querySelector<HTMLElement>('[role=tree]')?.focus())
</script>

<template>
	<div ref="pickerRoot" class="export-picker">
		<div class="export-picker__top">
			<!-- The tree lists only the folders inside the root. -->
			<NcButton
				class="export-picker__root"
				variant="secondary"
				:pressed="chosen === ROOT"
				v-bind="tip(t('honeycomb', 'Save the copy outside any folder'))"
				@click="setFolder(SLASH)">
				{{ t('honeycomb', 'Root folder') }}
			</NcButton>
			<NewFolder
				class="export-picker__new"
				:parent="chosen"
				:create="folders.create"
				@created="fireAndLog(onCreated($event), 'Could not show the new folder')" />
		</div>
		<div class="export-picker__tree">
			<FolderTree
				ref="exportFolderTree"
				tabindex="-1"
				:ticked="[chosen]"
				:listFolders="folders.list"
				single
				@toggle="setFolder" />
		</div>
	</div>
</template>

<style scoped>
.export-picker {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.export-picker__top {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
}

/* Two classes outrank the margin it has over the tree of the move dialog. */
.export-picker__top .export-picker__new {
	margin-block-end: 0;
}

.export-picker__root {
	min-height: max(var(--default-clickable-area), 44px);
}

.export-picker__tree {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
}

.export-picker__tree :deep([role='tree']:focus) {
	outline: none;
}
</style>
