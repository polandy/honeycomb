<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { EndDoneOffer } from '../logic/grid-done.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import FolderEndDone from './FolderEndDone.vue'
import { noOpenFolderText } from '../loupe/end-card-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	folder: string
	/** The previous folder's name; null before the first folder of the library. */
	previous?: string | null
	/** The next folder's name; null after the last folder of the library. */
	next: string | null
	/** Whether folders follow but all are done. */
	restDone?: boolean
	/** The grid's offer for the folder; null where it may not be marked done (FOLDERS-008.19). */
	offer?: EndDoneOffer | null
	/** Whether the folder's *Mark done* write runs. */
	busy?: boolean
}>(), { previous: null, restDone: false, offer: null, busy: false })

const emit = defineEmits<{
	previous: []
	next: []
	markDone: []
	markDoneNext: []
	reopen: []
}>()
</script>

<template>
	<div class="grid-end-row" role="row">
		<div class="grid-end-row__cell" role="rowheader">
			<span>{{ t('honeycomb', 'End of {folder}', { folder: props.folder }) }}</span>
			<FolderEndDone
				v-if="props.offer !== null"
				:offer="props.offer"
				:busy="props.busy"
				:next="props.next !== null"
				keys
				@markDone="emit('markDone')"
				@markDoneNext="emit('markDoneNext')"
				@reopen="emit('reopen')" />
			<NcButton
				v-if="props.previous !== null"
				v-bind="tip(t('honeycomb', 'Previous folder: {folder} ‹', { folder: props.previous }), keyCap('previous-folder'))"
				@click="emit('previous')">
				{{ t('honeycomb', 'Previous folder: {folder} ‹', { folder: props.previous }) }}
				<kbd>{{ keyCap('previous-folder') }}</kbd>
			</NcButton>
			<span v-if="props.restDone">{{ noOpenFolderText() }}</span>
			<NcButton
				v-if="props.next !== null"
				:variant="props.offer?.state === 'done' ? 'primary' : 'secondary'"
				v-bind="tip(t('honeycomb', 'Next folder: {folder} ›', { folder: props.next }), keyCap('next-folder'))"
				@click="emit('next')">
				{{ t('honeycomb', 'Next folder: {folder} ›', { folder: props.next }) }}
				<kbd>{{ keyCap('next-folder') }}</kbd>
			</NcButton>
		</div>
	</div>
</template>

<style scoped>
.grid-end-row__cell {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: calc(var(--default-grid-baseline) * 2);
}

.grid-end-row {
	margin: calc(var(--default-grid-baseline) * 3) var(--default-grid-baseline);
	padding: calc(var(--default-grid-baseline) * 3);
	border: 1px dashed var(--color-border-dark);
	border-radius: var(--border-radius-large);
	color: var(--color-text-maxcontrast);
}

@media (max-width: 599px) {
	.grid-end-row {
		--default-clickable-area: 44px;
	}

	/* A key cap has no room beside a label on a phone and would push the label out of view. */
	.grid-end-row :deep(kbd) {
		display: none;
	}
}
</style>
