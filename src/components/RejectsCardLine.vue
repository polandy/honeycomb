<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderRow } from '../logic/folder-row.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { rejectsInRows } from '../logic/library-rejects.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { originalsLockText, rejectsLineText } from '../trash/rejects-text.ts'

const props = defineProps<{
	/** The folder rows of the shown level, subfolders included. */
	rows: readonly FolderRow[]
	/** Whether an admin protects the originals, which shows the lock line instead (DELETE-005.3). */
	originalsProtected?: boolean
}>()

const emit = defineEmits<{
	/** Open *Delete rejected…* for the shown level (DELETE-005.1). */
	delete: []
}>()

const rejects = computed(() => rejectsInRows(props.rows))
</script>

<template>
	<p v-if="props.originalsProtected" class="rejects-line rejects-line--locked">
		<AppIcon name="lock" />
		<span>{{ originalsLockText() }}</span>
	</p>
	<p v-else-if="rejects.photos === 0" class="rejects-line rejects-line--empty">
		{{ t('honeycomb', 'No rejected photos here.') }}
	</p>
	<div v-else class="rejects-line">
		<span class="rejects-line__text">{{ rejectsLineText(rejects.photos, rejects.bytes, rejects.folders) }}</span>
		<NcButton variant="error" v-bind="tip(t('honeycomb', 'Delete rejected…'))" @click="emit('delete')">
			<template #icon>
				<AppIcon name="trash" />
			</template>
			{{ t('honeycomb', 'Delete rejected…') }}
		</NcButton>
	</div>
</template>

<style scoped>
.rejects-line {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.rejects-line__text {
	flex: 1;
	min-width: 12rem;
	color: var(--color-main-text);
}
</style>
