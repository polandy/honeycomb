<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import AppIcon from '../components/AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** One of the loupe's large flag buttons, or a control of its row. */
	size: 'large' | 'row'
}>()

const emit = defineEmits<{ click: [] }>()
</script>

<template>
	<button
		type="button"
		class="edit-button"
		:class="`edit-button--${props.size}`"
		data-edit-button
		:aria-label="t('honeycomb', 'Edit')"
		v-bind="tip(t('honeycomb', 'Edit this photo'), keyCap('edit'), true)"
		@click="emit('click')">
		<AppIcon name="settings" />
		<span class="edit-button__label">{{ t('honeycomb', 'Edit') }}</span>
	</button>
</template>

<style scoped>
.edit-button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: var(--default-clickable-area);
	min-height: var(--default-clickable-area);
	padding: 0 calc(3 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

/* Nextcloud's own button states would bring a light background into the dark loupe. */
.edit-button:focus,
.edit-button:active {
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.edit-button:hover {
	background: var(--color-background-hover);
	color: var(--color-main-text);
}

.edit-button:focus-visible {
	outline: 2px solid var(--honeycomb-stage-text);
	outline-offset: 2px;
}

/* Both classes outrank the margin Nextcloud gives every button. */
.edit-button.edit-button--large {
	width: 100%;
	margin: 0;
	height: 100%;
	font-size: 16px;
	font-weight: bold;
}

/* A narrow phone keeps the words of the three flags (EDIT-004.1). */
@media (max-width: 399px) {
	.edit-button__label {
		display: none;
	}
}

@media (orientation: landscape) and (pointer: fine) {
	.edit-button--large {
		font-size: 13px;
	}
}
</style>
