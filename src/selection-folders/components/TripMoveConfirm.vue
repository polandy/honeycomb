<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../../api/index.ts'
import type { MovePlan } from '../trip-move-plan.ts'

import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FolderTree from '../../components/FolderTree.vue'
import FolderPlace from './FolderPlace.vue'
import { t } from '../../shared/l10n.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { chooseAFolderText, chooseAnotherFolderText, moveConfirmButton, moveConfirmTitle, moveLineText } from '../selection-folders-move-text.ts'

const props = defineProps<{
	plan: MovePlan
	listFolders: (path: string) => Promise<Folder[]>
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
	/** The user chose the folder a selection folder's photos go to. */
	target: [folderId: number, path: string]
}>()

/** The selection folder whose target the picker chooses. */
const choosing = ref<number | null>(null)

/** Takes the picked folder as the target and closes the picker. */
function choose(path: string) {
	if (choosing.value !== null) {
		emit('target', choosing.value, path)
	}
	choosing.value = null
}
</script>

<template>
	<ConfirmDialog
		:title="moveConfirmTitle(props.plan.photos.length)"
		:confirmLabel="moveConfirmButton(props.plan.photos.length)"
		:confirmBlocked="props.plan.photos.length === 0 ? t('honeycomb', 'No photos to move') : null"
		cancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')">
		<ul class="trip-move-confirm__lines">
			<li v-for="line in props.plan.lines" :key="line.folderId" data-move-line>
				<FolderPlace class="trip-move-confirm__name" :path="line.path" />
				<span class="trip-move-confirm__target">{{ line.target === null ? chooseAFolderText() : moveLineText(line.count, line.target) }}</span>
				<NcButton variant="tertiary" v-bind="tip(chooseAnotherFolderText())" @click="choosing = choosing === line.folderId ? null : line.folderId">
					{{ chooseAnotherFolderText() }}
				</NcButton>
			</li>
		</ul>
		<div v-if="choosing !== null" data-move-picker>
			<FolderTree
				:ticked="[]"
				:listFolders="props.listFolders"
				single
				@toggle="choose" />
		</div>
	</ConfirmDialog>
</template>

<style scoped>
.trip-move-confirm__lines {
	display: grid;
	gap: 8px;
	list-style: none;
	margin: 0 0 8px;
	padding: 0;
}

.trip-move-confirm__lines li {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0 12px;
}

.trip-move-confirm__name {
	font-weight: 600;
	overflow-wrap: anywhere;
}

.trip-move-confirm__target {
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}
</style>
