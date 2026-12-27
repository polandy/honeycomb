<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../../api/index.ts'
import type { MovePlan } from '../trip-move-plan.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FolderTree from '../../components/FolderTree.vue'
import FolderPlace from './FolderPlace.vue'
import MoveCopyList from './MoveCopyList.vue'
import { t } from '../../shared/l10n.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { chooseAFolderText, chooseAnotherFolderText, moveConfirmButton, moveConfirmTitle, moveLineText } from '../selection-folders-move-text.ts'

const props = defineProps<{
	plan: MovePlan
	/** What the page knows of the names taken in the target folders (SELFOLDERS-006.14). */
	names: string
	listFolders: (path: string) => Promise<Folder[]>
}>()

const emit = defineEmits<{
	cancel: []
	confirm: []
	/** The user chose the folder a selection folder's photos go to. */
	target: [folderId: number, path: string]
	/** Ticks copies or takes their ticks out. */
	tick: [leadIds: readonly number[], on: boolean]
}>()

/** A plural label, so "Move 0 photos" fits in the room of one photo too. */
const PLURAL = 2
/** The confirm button's label with every copy ticked. */
const widest = computed(() => moveConfirmButton(Math.max(PLURAL, props.plan.lines.reduce((sum, line) => sum + line.most, 0))))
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
		:confirmWidest="widest"
		:confirmBlocked="props.plan.photos.length === 0 ? t('honeycomb', 'No photos to move') : null"
		cancel
		@cancel="emit('cancel')"
		@confirm="emit('confirm')">
		<p class="trip-move-confirm__names" role="status" data-move-names>
			{{ props.names }}
		</p>
		<ul class="trip-move-confirm__lines">
			<li v-for="line in props.plan.lines" :key="line.folderId" data-move-line>
				<FolderPlace class="trip-move-confirm__name" :path="line.path" />
				<span class="trip-move-confirm__target" :data-widest="line.target === null ? undefined : moveLineText(line.most, line.target)">
					<span>{{ line.target === null ? chooseAFolderText() : moveLineText(line.count, line.target) }}</span>
				</span>
				<NcButton variant="tertiary" v-bind="tip(chooseAnotherFolderText())" @click="choosing = choosing === line.folderId ? null : line.folderId">
					{{ chooseAnotherFolderText() }}
				</NcButton>
				<!-- Under its own line, so a long list of copies never puts it out of sight. -->
				<div v-if="choosing === line.folderId" class="trip-move-confirm__picker" data-move-picker>
					<FolderTree
						:ticked="[]"
						:listFolders="props.listFolders"
						single
						@toggle="choose" />
				</div>
				<MoveCopyList
					v-if="line.copies.length > 0"
					class="trip-move-confirm__copies"
					:copies="line.copies"
					@tick="(leadIds, on) => emit('tick', leadIds, on)" />
			</li>
		</ul>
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
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	gap: 0 12px;
}

/* Two lines stay free, so a longer text on a phone moves no row. */
.trip-move-confirm__names {
	min-height: 2lh;
	margin: 0 0 8px;
}

.trip-move-confirm__name,
.trip-move-confirm__picker,
.trip-move-confirm__copies {
	grid-column: 1 / -1;
}

.trip-move-confirm__name {
	font-weight: 600;
	overflow-wrap: anywhere;
}

.trip-move-confirm__target {
	display: grid;
	font-variant-numeric: tabular-nums;
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}

/* The line with every copy ticked reserves its room, so a tick moves nothing below. */
.trip-move-confirm__target::before {
	content: attr(data-widest);
	visibility: hidden;
}

.trip-move-confirm__target::before,
.trip-move-confirm__target > span {
	grid-area: 1 / 1;
}

@media only screen and (max-width: 520px) {
	.trip-move-confirm__lines li {
		grid-template-columns: minmax(0, 1fr);
		justify-items: start;
	}

	.trip-move-confirm__picker,
	.trip-move-confirm__copies {
		justify-self: stretch;
	}
}
</style>
