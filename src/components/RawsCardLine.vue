<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderRow } from '../logic/folder-row.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { rawsInRows } from '../logic/library-raws.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { rawsLineText } from '../trash/raws-text.ts'

const props = defineProps<{
	/** The folder rows of the shown level. */
	rows: readonly FolderRow[]
}>()

const emit = defineEmits<{
	/** Open *Remove RAWs…* for the shown level (DELETE-006.1). */
	remove: []
}>()

const raws = computed(() => rawsInRows(props.rows))
</script>

<template>
	<div v-if="raws.photos > 0" class="raws-line">
		<span class="raws-line__text">{{ rawsLineText(raws.photos, raws.bytes, raws.folders) }}</span>
		<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Remove RAWs…'))" @click="emit('remove')">
			<template #icon>
				<AppIcon name="trash" />
			</template>
			{{ t('honeycomb', 'Remove RAWs…') }}
		</NcButton>
	</div>
</template>

<style scoped>
.raws-line {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	margin: 0;
}

.raws-line__text {
	flex: 1;
	min-width: 12rem;
}
</style>
