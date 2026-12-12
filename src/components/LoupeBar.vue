<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeBarControls } from '../logic/loupe-bar.ts'

import AppIcon from './AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	controls: LoupeBarControls
	/** Whether a preview tier of the shown photo painted, for the page and its tests (LOUPE-002.28). */
	painted: boolean
}>()

const emit = defineEmits<{ undo: [], reject: [], next: [] }>()

// Next shows the key that goes on today; KEYS-001.20 makes it Space.
const NEXT_KEY = keyCap('arrows', 1)
</script>

<template>
	<div class="loupe-bar"
		role="group"
		:aria-label="t('honeycomb', 'Flag')"
		:data-painted="props.painted || undefined">
		<button
			type="button"
			class="loupe-bar__button loupe-bar__undo"
			:disabled="!props.controls.undo"
			:aria-label="t('honeycomb', 'Undo')"
			v-bind="tip(t('honeycomb', 'Undo'), keyCap('undo'), true)"
			@click="emit('undo')">
			<AppIcon name="undo" />
		</button>
		<button
			type="button"
			class="loupe-bar__button loupe-bar__reject"
			:disabled="!props.controls.reject"
			:aria-pressed="props.controls.rejectPressed"
			:aria-label="t('honeycomb', 'Reject')"
			@click="emit('reject')">
			<AppIcon name="flagX" />
			<span>{{ t('honeycomb', 'Reject') }}</span>
			<kbd class="loupe-bar__key">{{ keyCap('reject') }}</kbd>
		</button>
		<button
			type="button"
			class="loupe-bar__button loupe-bar__next"
			:disabled="!props.controls.next"
			:aria-label="t('honeycomb', 'Next')"
			@click="emit('next')">
			<span>{{ t('honeycomb', 'Next') }}</span>
			<AppIcon name="chevronRight" />
			<kbd class="loupe-bar__key">{{ NEXT_KEY }}</kbd>
		</button>
	</div>
</template>

<style scoped>
/* A fixed grid: no control moves or resizes after an action (LOUPE-002.27). */
.loupe-bar {
	display: grid;
	flex: none;
	grid-template-columns: 56px 1fr 1fr;
	gap: calc(2 * var(--default-grid-baseline));
	box-sizing: border-box;
	height: var(--loupe-bar-height, 72px);
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	background: var(--color-main-background);
}

.loupe-bar__button {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: 44px;
	min-height: 44px;
	margin: 0;
	border: 2px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 16px;
	font-weight: bold;
	cursor: pointer;
}

.loupe-bar__undo {
	border-style: dashed;
}

.loupe-bar__reject {
	border-color: var(--honeycomb-reject-fill);
	color: var(--color-error-text, var(--honeycomb-reject-fill));
}

.loupe-bar__reject[aria-pressed='true'] {
	background: var(--honeycomb-reject-fill);
	color: #fff;
}

.loupe-bar__next {
	border-color: var(--color-main-text);
}

/* Nextcloud's own button hover would bring a light background into the dark loupe. */
.loupe-bar__button:hover:not(:disabled, [aria-pressed='true']) {
	background: var(--color-background-hover);
}

.loupe-bar__button:disabled {
	cursor: default;
	opacity: .5;
}

.loupe-bar__key {
	display: none;
	font-size: 12px;
	font-weight: normal;
	color: var(--color-text-maxcontrast);
}

@media (pointer: fine) {
	.loupe-bar {
		grid-template-columns: 56px 200px 200px;
		justify-content: center;
	}

	.loupe-bar__key {
		display: inline;
	}
}
</style>
