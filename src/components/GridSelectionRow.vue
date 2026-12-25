<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { leaveModeText } from '../shared/feedback-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** How many pictures are selected. */
	selected: number
	/** Whether the filter panel is open. */
	filtersOpen: boolean
	/** How many filters narrow the view. */
	activeFilters: number
}>()

const emit = defineEmits<{ selectAll: [], selectNone: [], done: [], 'update:filtersOpen': [open: boolean] }>()

const countText = () => n('honeycomb', '{count} selected', '{count} selected', props.selected, { count: formatNumber(props.selected) })
const filtersLabel = () => props.activeFilters > 0 ? t('honeycomb', 'Filters ({count})', { count: formatNumber(props.activeFilters) }) : t('honeycomb', 'Filters')
</script>

<template>
	<div class="grid-selection-row">
		<NcActions
			class="grid-selection-row__count"
			forceMenu
			variant="tertiary"
			:menuName="countText()"
			:ariaLabel="countText()"
			v-bind="tip(countText())">
			<NcActionButton closeAfterClick v-bind="tip(t('honeycomb', 'Select all (filtered)'), keyCap('select-all'))" @click="emit('selectAll')">
				{{ t('honeycomb', 'Select all (filtered)') }}
			</NcActionButton>
			<NcActionButton closeAfterClick v-bind="tip(t('honeycomb', 'None'), keyCap('select-none'))" @click="emit('selectNone')">
				{{ t('honeycomb', 'None') }}
			</NcActionButton>
		</NcActions>
		<span class="grid-selection-row__spacer" />
		<NcButton
			class="grid-selection-row__filters"
			variant="tertiary"
			:ariaLabel="filtersLabel()"
			:aria-expanded="props.filtersOpen"
			v-bind="tip(filtersLabel())"
			@click="emit('update:filtersOpen', !props.filtersOpen)">
			<template #icon>
				<AppIcon name="filter" />
			</template>
			{{ t('honeycomb', 'Filters') }}
			<span v-if="props.activeFilters > 0" class="grid-selection-row__badge" aria-hidden="true">{{ formatNumber(props.activeFilters) }}</span>
		</NcButton>
		<NcButton variant="primary" v-bind="tip(leaveModeText(), keyCap('close'))" @click="emit('done')">
			{{ leaveModeText() }}
		</NcButton>
	</div>
</template>

<style scoped>
.grid-selection-row {
	display: flex;
	flex: 1 1 100%;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-width: 0;
}

.grid-selection-row__count {
	font-weight: bold;
}

.grid-selection-row__spacer {
	flex: 1;
}

.grid-selection-row__badge {
	margin-inline-start: var(--default-grid-baseline);
	padding: 0 calc(1.5 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 0.85em;
}
</style>
