<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import { computed } from 'vue'
import DeleteStats from './DeleteStats.vue'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { notTouchedText, pictureCountsText } from '../trash/rejects-text.ts'
import { trashBinNote } from '../trash/trash-text.ts'

const props = defineProps<{
	flow: LibraryRejectsFlow
}>()

const summary = computed(() => props.flow.summary.value)
const stats = computed(() => [
	{ value: formatNumber(summary.value.photos), label: n('honeycomb', 'photo', 'photos', summary.value.photos) },
	{ value: formatNumber(summary.value.files), label: n('honeycomb', 'file', 'files', summary.value.files) },
	{ value: formatFileSize(props.flow.shownSize.value), label: t('honeycomb', 'freed later') },
])
const folders = computed(() => summary.value.folders.map((folder) => `${baseName(folder.path)} (${formatNumber(folder.photos)})`).join(', '))
const left = computed(() => props.flow.choice.value.left.map((folder) => ({ name: baseName(folder.path), why: folder.why })))

/** The last segment of a path, the folder's name. */
function baseName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1)
}
</script>

<template>
	<div class="rejects-summary">
		<h3>{{ t('honeycomb', 'Move the rejected photos to the trash bin?') }}</h3>
		<DeleteStats :stats="stats" />
		<p>{{ pictureCountsText(summary.pairs, summary.singles, summary.sidecars) }}</p>
		<p>{{ folders }}</p>
		<p v-if="left.length > 0">
			{{ notTouchedText(left) }}
		</p>
		<p class="rejects-summary__note">
			{{ trashBinNote() }}
		</p>
		<label v-if="props.flow.typedNeeded.value" class="rejects-summary__typed">
			{{ t('honeycomb', 'Type delete to confirm') }}
			<input
				type="text"
				autocomplete="off"
				autocapitalize="none"
				autocorrect="off"
				spellcheck="false"
				:value="props.flow.typed.value"
				@input="props.flow.setTyped(($event.target as HTMLInputElement).value)">
		</label>
	</div>
</template>

<style scoped>
.rejects-summary__note {
	color: var(--color-text-maxcontrast);
}

.rejects-summary__typed {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
}
</style>
