<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The placeholders of the row. */
	count: number
	tileWidth: number
	gap: number
	/** Whether the section's listing failed, so the row shows its error instead. */
	failed: boolean
	/** Whether this is the section's first placeholder row, which holds the error. */
	first: boolean
}>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
	<div v-if="props.failed && props.first" class="grid-pending__failed photo-grid__failed">
		<span>{{ t('honeycomb', 'Could not list this folder. Its photos are not shown.') }}</span>
		<NcButton v-bind="tip(t('honeycomb', 'Try again'))" @click="emit('retry')">
			{{ t('honeycomb', 'Try again') }}
		</NcButton>
	</div>
	<template v-else-if="!props.failed">
		<div
			v-for="column in props.count"
			:key="column"
			class="grid-pending__tile photo-grid__placeholder skeleton-tile"
			aria-hidden="true"
			:style="{ left: `${(column - 1) * (props.tileWidth + props.gap)}px`, width: `${props.tileWidth}px` }" />
	</template>
</template>

<style scoped>
.grid-pending__failed {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	height: 100%;
	padding: 0 var(--default-grid-baseline);
	color: var(--color-error-text);
}

.grid-pending__failed > span {
	flex: 1 1 auto;
	min-width: 0;
}

.grid-pending__failed > :last-child {
	flex-shrink: 0;
}

.grid-pending__tile {
	position: absolute;
	top: 0;
	height: 100%;
	border-radius: var(--border-radius);
}
</style>

<style src="../grid/skeleton-tile.css" />
