<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeBarControls } from '../logic/loupe-bar.ts'

import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	controls: LoupeBarControls
	/** Whether a preview tier of the shown photo painted, for the page and its tests (LOUPE-002.28). */
	painted: boolean
}>()

const emit = defineEmits<{ undo: [], reject: [], next: [] }>()

/** The buttons from the left; the mirrored bar reads Next, Reject, Undo (LOUPE-002.32). */
const order = computed(() => (props.controls.mirrored ? ['next', 'reject', 'undo'] as const : ['undo', 'reject', 'next'] as const))

const NEXT_KEY = keyCap('space-next')
/** Why *Reject* waits: the bar shows no photo the user may decide. */
const decisionOff = t('honeycomb', 'No photo here to decide, or it is read only')
</script>

<template>
	<div
		class="loupe-bar"
		role="group"
		:class="{ 'loupe-bar--mirrored': props.controls.mirrored }"
		:aria-label="t('honeycomb', 'Flag')"
		:data-painted="props.painted || undefined">
		<template v-for="id in order" :key="id">
			<button
				v-if="id === 'undo'"
				type="button"
				class="loupe-bar__button loupe-bar__undo"
				:aria-label="t('honeycomb', 'Undo')"
				v-bind="blockedTip(t('honeycomb', 'Undo'), props.controls.undo ? null : t('honeycomb', 'Nothing to undo'), keyCap('undo'), true)"
				@click="emit('undo')">
				<AppIcon name="undo" />
			</button>
			<button
				v-else-if="id === 'reject'"
				type="button"
				class="loupe-bar__button loupe-bar__reject"
				:aria-pressed="props.controls.rejectPressed"
				:aria-label="t('honeycomb', 'Reject')"
				v-bind="blockedTip(t('honeycomb', 'Reject'), props.controls.reject ? null : decisionOff, keyCap('reject'), true)"
				@click="emit('reject')">
				<AppIcon name="flagX" />
				<span>{{ t('honeycomb', 'Reject') }}</span>
				<kbd class="loupe-bar__key" aria-hidden="true" :data-key="keyCap('reject')" />
			</button>
			<button
				v-else
				type="button"
				class="loupe-bar__button loupe-bar__next"
				:aria-label="t('honeycomb', 'Next')"
				v-bind="blockedTip(t('honeycomb', 'Next'), props.controls.next ? null : t('honeycomb', 'No photo after this one'), NEXT_KEY, true)"
				@click="emit('next')">
				<span>{{ t('honeycomb', 'Next') }}</span>
				<AppIcon name="chevronRight" />
				<kbd class="loupe-bar__key" aria-hidden="true" :data-key="NEXT_KEY" />
			</button>
		</template>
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

.loupe-bar--mirrored {
	grid-template-columns: 1fr 1fr 56px;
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
.loupe-bar__button:hover:not([aria-disabled='true'], [aria-pressed='true']) {
	background: var(--color-background-hover);
}

/* Drawn, not written: a button's name must hold all of its text (WCAG 2.5.3). */
.loupe-bar__key::after {
	content: attr(data-key);
}

.loupe-bar__key {
	display: none;
	font-size: 12px;
	font-weight: normal;
	color: var(--color-text-maxcontrast);
}

@media (pointer: fine) {
	.loupe-bar {
		grid-template-columns: 56px minmax(0, 200px) minmax(0, 200px);
		justify-content: center;
	}

	.loupe-bar--mirrored {
		grid-template-columns: minmax(0, 200px) minmax(0, 200px) 56px;
	}

	.loupe-bar__key {
		display: inline;
	}
}
</style>
