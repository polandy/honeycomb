<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** How many pictures are selected. */
	selected: number
	/** The label of the button that selects all, naming what "all" is. */
	allLabel: string
}>()

const emit = defineEmits<{
	selectAll: []
	selectNone: []
	done: []
}>()
</script>

<template>
	<div class="selection-row">
		<span class="selection-row__count">{{ n('honeycomb', '{count} selected', '{count} selected', props.selected, { count: formatNumber(props.selected) }) }}</span>
		<NcButton
			variant="tertiary"
			:ariaLabel="props.allLabel"
			v-bind="tip(props.allLabel, keyCap('select-all'))"
			@click="emit('selectAll')">
			<span class="selection-row__long">{{ props.allLabel }}</span>
			<span class="selection-row__short">{{ t('honeycomb', 'All') }}</span>
		</NcButton>
		<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'None'), keyCap('select-none'))" @click="emit('selectNone')">
			{{ t('honeycomb', 'None') }}
		</NcButton>
		<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Done'), keyCap('close'))" @click="emit('done')">
			{{ t('honeycomb', 'Done') }}
		</NcButton>
	</div>
</template>

<style scoped>
.selection-row {
	display: flex;
	flex-basis: 100%;
	flex-wrap: wrap;
	order: 1;
	align-items: center;
	gap: var(--default-grid-baseline);
}

.selection-row__count {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	font-weight: bold;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.selection-row__short {
	display: none;
}

/* A phone shares the toolbar's second row with Filters and More, so the row stays one line (GRID-003.20). */
@media (max-width: 599px) {
	.selection-row {
		flex: 1 1 240px;
		flex-wrap: nowrap;
		min-width: 0;
		order: 0;
	}

	.selection-row :deep(.button-vue) {
		flex: none;
		min-width: 0;
		padding-inline: calc(2 * var(--default-grid-baseline));
	}

	.selection-row__long {
		display: none;
	}

	.selection-row__short {
		display: inline;
	}
}
</style>
