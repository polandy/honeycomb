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

const emit = defineEmits<{ undo: [], reject: [], next: [], pick: [] }>()

/** Why *Pick* and *Reject* wait: the edges show no photo the user may decide. */
const decisionOff = t('honeycomb', 'No photo here to decide, or it is read only')

/** The stack at the thumb of the right hand: Reject above Next; the mirrored one has them at the left (LOUPE-002.22, .32). */
const primary = computed(() => (props.controls.mirrored ? 'left' : 'right'))
const secondary = computed(() => (props.controls.mirrored ? 'right' : 'left'))
</script>

<template>
	<div class="loupe-edges" :data-painted="props.painted || undefined">
		<div
			class="loupe-edges__stack"
			:data-side="secondary"
			role="group"
			:aria-label="t('honeycomb', 'Pick and Undo')">
			<button
				type="button"
				class="loupe-edges__button loupe-edges__pick"
				:aria-pressed="props.controls.pickPressed"
				:aria-label="t('honeycomb', 'Pick')"
				v-bind="blockedTip(t('honeycomb', 'Pick'), props.controls.pick ? null : decisionOff, keyCap('pick'), true)"
				@click="emit('pick')">
				<AppIcon :name="props.controls.pickPressed ? 'flagPick' : 'flagOutline'" />
				<span>{{ t('honeycomb', 'Pick') }}</span>
			</button>
			<button
				type="button"
				class="loupe-edges__button loupe-edges__undo"
				:aria-label="t('honeycomb', 'Undo')"
				v-bind="blockedTip(t('honeycomb', 'Undo'), props.controls.undo ? null : t('honeycomb', 'Nothing to undo'), keyCap('undo'), true)"
				@click="emit('undo')">
				<AppIcon name="undo" />
				<span>{{ t('honeycomb', 'Undo') }}</span>
			</button>
		</div>
		<div
			class="loupe-edges__stack"
			:data-side="primary"
			role="group"
			:aria-label="t('honeycomb', 'Reject and Next')">
			<button
				type="button"
				class="loupe-edges__button loupe-edges__reject"
				:aria-pressed="props.controls.rejectPressed"
				:aria-label="t('honeycomb', 'Reject')"
				v-bind="blockedTip(t('honeycomb', 'Reject'), props.controls.reject ? null : decisionOff, keyCap('reject'), true)"
				@click="emit('reject')">
				<AppIcon name="flagX" />
				<span>{{ t('honeycomb', 'Reject') }}</span>
			</button>
			<button
				type="button"
				class="loupe-edges__button loupe-edges__next"
				:aria-label="t('honeycomb', 'Next')"
				v-bind="blockedTip(t('honeycomb', 'Next'), props.controls.next ? null : t('honeycomb', 'No photo after this one'), keyCap('space-next'), true)"
				@click="emit('next')">
				<AppIcon name="chevronRight" />
				<span>{{ t('honeycomb', 'Next') }}</span>
			</button>
		</div>
	</div>
</template>

<style scoped>
/* The stacks hold the controls still above the rating row and the filmstrip, in the lower half (LOUPE-002.22, .27). */
.loupe-edges {
	display: contents;
}

.loupe-edges__stack {
	position: absolute;
	z-index: 2;
	bottom: calc(var(--photo-loupe-strip, 0px) + var(--photo-loupe-overlay-strip, 0px) + var(--photo-loupe-row, 56px) + 2 * var(--default-grid-baseline));
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.loupe-edges__stack[data-side='left'] {
	inset-inline-start: calc(var(--photo-loupe-rail, 0px) + 2 * var(--default-grid-baseline));
}

.loupe-edges__stack[data-side='right'] {
	inset-inline-end: calc(var(--photo-loupe-panel, 0px) + var(--photo-loupe-rail, 0px) + 2 * var(--default-grid-baseline));
}

.loupe-edges__button {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 2px;
	box-sizing: border-box;
	width: var(--loupe-edge-width, 92px);
	height: 56px;
	margin: 0;
	padding: 0;
	border: 2px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 14px;
	font-weight: bold;
	box-shadow: 0 2px 10px rgb(0 0 0 / 40%);
	cursor: pointer;
}

.loupe-edges__reject {
	border-color: var(--honeycomb-reject-fill);
	color: var(--color-error-text, var(--honeycomb-reject-fill));
}

.loupe-edges__reject[aria-pressed='true'] {
	background: var(--honeycomb-reject-fill);
	color: #fff;
}

.loupe-edges__pick {
	border-color: var(--honeycomb-pick-fill);
	color: var(--color-success-text, var(--honeycomb-pick-fill));
}

.loupe-edges__pick[aria-pressed='true'] {
	background: var(--honeycomb-pick-fill);
	color: #fff;
}

.loupe-edges__undo {
	border-style: dashed;
}

.loupe-edges__next {
	border-color: var(--color-main-text);
}

/* Nextcloud's own button hover would bring a light background into the dark loupe. */
.loupe-edges__button:hover:not([aria-disabled='true'], [aria-pressed='true']) {
	background: var(--color-background-hover);
}
</style>
