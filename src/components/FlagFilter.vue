<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Flag } from '../logic/decision.ts'

import { t } from '@nextcloud/l10n'
import AppIcon from './AppIcon.vue'
import { FLAG_ICONS } from '../cull/flag-icons.ts'
import { toggleChip } from '../logic/picture-filter.ts'
import { formatNumber } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	flags: ReadonlySet<Flag>
	/** The server's count per flag, shown on the chips; none while counting or for a folder source (IMMICH-002.13). */
	counts?: Readonly<Record<Flag, number>> | null
	/** Below 1024 px the chips show icon and count, from 1024 px icon and name (GRID-002.13); else icons only below 600 px. */
	compact?: boolean
}>(), { counts: null, compact: false })

const emit = defineEmits<{
	'update:flags': [flags: ReadonlySet<Flag>]
}>()

const CHIPS: readonly { flag: Flag, label: () => string }[] = [
	{ flag: 'picked', label: () => t('honeycomb', 'Picked') },
	{ flag: 'unflagged', label: () => t('honeycomb', 'Unflagged') },
	{ flag: 'rejected', label: () => t('honeycomb', 'Rejected') },
]
</script>

<template>
	<div
		class="flag-filter"
		:class="{ 'flag-filter--compact': props.compact }"
		role="group"
		:aria-label="t('honeycomb', 'Flag')">
		<button
			v-for="chip in CHIPS"
			:key="chip.flag"
			type="button"
			class="flag-filter__chip"
			:aria-label="chip.label()"
			:aria-pressed="props.flags.has(chip.flag)"
			@click="emit('update:flags', toggleChip(props.flags, chip.flag))">
			<AppIcon :name="FLAG_ICONS[chip.flag]" />
			<span class="flag-filter__label">{{ chip.label() }}</span>
			<span v-if="props.counts !== null" class="flag-filter__count">{{ formatNumber(props.counts[chip.flag]) }}</span>
		</button>
	</div>
</template>

<style scoped>
.flag-filter {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline);
}

.flag-filter__count {
	font-weight: normal;
}

.flag-filter__chip :deep(.app-icon) {
	width: 16px;
	height: 16px;
}

.flag-filter__chip {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--default-grid-baseline);
	min-width: 28px;
	min-height: 28px;
	margin: 0;
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: 14px;
	font-size: 13px;
	background: var(--color-background-hover);
	color: var(--color-main-text);
	cursor: pointer;
}

.flag-filter__chip[aria-pressed="true"] {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: bold;
}

.flag-filter__chip:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

/* On a phone the chips show their icons only; aria-label keeps the name. */
@media (max-width: 599px) {
	.flag-filter__label {
		display: none;
	}
}

/* The compact chips swap the name for the count below 1024 px. */
@media (max-width: 1023px) {
	.flag-filter--compact .flag-filter__label {
		display: none;
	}
}

@media (min-width: 1024px) {
	.flag-filter--compact .flag-filter__count {
		display: none;
	}
}

@media (pointer: coarse) {
	.flag-filter__chip {
		min-height: var(--default-clickable-area);
		border-radius: calc(var(--default-clickable-area) / 2);
	}
}
</style>
