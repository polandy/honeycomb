<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LookalikeChip } from '../logic/lookalikes.ts'

import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { CHIP_KIND } from '../logic/lookalikes.ts'
import { lookalikeChipText } from '../loupe/lookalike-chip.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{ chip: LookalikeChip }>()

const emit = defineEmits<{ open: [], retry: [] }>()

const text = computed(() => lookalikeChipText(props.chip))
</script>

<template>
	<span class="loupe-title-row__lookalikes-anchor">
		<span v-if="props.chip.kind === CHIP_KIND.WAITING" class="loupe-title-row__lookalikes" aria-hidden="true" />
		<button
			v-else
			type="button"
			class="loupe-title-row__lookalikes"
			:class="{ 'loupe-title-row__lookalikes--failed': props.chip.kind === CHIP_KIND.FAILED }"
			:aria-label="text.name"
			:aria-busy="props.chip.kind === CHIP_KIND.CHECKING ? 'true' : undefined"
			v-bind="tip(text.name, props.chip.kind === CHIP_KIND.FAILED ? undefined : keyCap('lookalikes'))"
			@click="props.chip.kind === CHIP_KIND.FAILED ? emit('retry') : emit('open')">
			<span v-if="props.chip.kind === CHIP_KIND.CHECKING" class="loupe-title-row__lookalikes-spinner" aria-hidden="true" />
			<AppIcon v-else-if="props.chip.kind === CHIP_KIND.FAILED" name="warn" />
			<AppIcon v-else-if="props.chip.kind === CHIP_KIND.NONE" name="check" />
			<AppIcon v-else class="loupe-title-row__lookalikes-mark" name="duplicates" />
			<span v-if="text.label !== ''" class="loupe-title-row__lookalikes-word">{{ text.label }}</span>
		</button>
		<span class="loupe-title-row__lookalikes-status" role="status">{{ text.spoken }}</span>
	</span>
</template>

<style scoped>
.loupe-title-row__lookalikes-anchor {
	position: relative;
	display: flex;
	flex-shrink: 0;
}

/* One slot of 148 px, so the answer replaces Checking… without moving anything; the row's class outweighs Nextcloud's button margin (LOUPE-001.44). */
.loupe-title-row .loupe-title-row__lookalikes {
	box-sizing: border-box;
	display: inline-flex;
	flex-shrink: 0;
	gap: 6px;
	align-items: center;
	justify-content: center;
	width: 148px;
	height: var(--default-clickable-area, 44px);
	min-height: 0;
	margin: 0;
	padding: 0 6px;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: 22px;
	background: transparent;
	color: var(--color-main-text);
	font-size: var(--font-size-small, 0.875em);
	white-space: nowrap;
	cursor: pointer;
}

.loupe-title-row span.loupe-title-row__lookalikes {
	border-color: transparent;
	cursor: default;
}

.loupe-title-row .loupe-title-row__lookalikes--failed {
	border-color: var(--color-error-text);
	color: var(--color-error-text);
}

.loupe-title-row__lookalikes-mark {
	display: none;
}

.loupe-title-row__lookalikes-word {
	overflow: hidden;
	text-overflow: ellipsis;
}

.loupe-title-row__lookalikes-spinner {
	flex-shrink: 0;
	width: 14px;
	height: 14px;
	border: 2px solid var(--color-border-maxcontrast);
	border-top-color: var(--color-main-text);
	border-radius: 50%;
	animation: loupe-lookalikes-spin 1s linear infinite;
}

@keyframes loupe-lookalikes-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.loupe-title-row__lookalikes-spinner {
		animation: none;
	}
}

/* In a title row without room for its words the chip is its icon, the words are in the name (LOUPE-001.44). */
.loupe-title-row[data-fit~='copies'] .loupe-title-row__lookalikes {
	width: var(--default-clickable-area, 44px);
	padding: 0;
}

.loupe-title-row[data-fit~='copies'] .loupe-title-row__lookalikes-word {
	display: none;
}

.loupe-title-row[data-fit~='copies'] .loupe-title-row__lookalikes-mark {
	display: block;
}

/* After that the chip is its entry in More, but a failed check keeps its warning icon and its retry (LOUPE-001.51). */
.loupe-title-row[data-fit~='copies-chip'] .loupe-title-row__lookalikes:not(.loupe-title-row__lookalikes--failed) {
	display: none;
}

/* On a phone the chip is its icon in the 28 px status line (LOUPE-001.44). */
@media (max-width: 520px) {
	.loupe-title-row .loupe-title-row__lookalikes {
		width: 28px;
		height: 28px;
		padding: 0;
	}

	.loupe-title-row__lookalikes-word {
		display: none;
	}

	.loupe-title-row__lookalikes-mark {
		display: block;
	}
}

.loupe-title-row__lookalikes-status {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
</style>
