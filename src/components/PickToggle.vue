<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	pressed: boolean
	/** Why it waits; null when it runs (APP-002.14). */
	blocked: string | null
}>()

const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
	<button
		type="button"
		class="pick-toggle"
		:aria-pressed="props.pressed"
		v-bind="blockedTip(t('honeycomb', 'Pick'), props.blocked, keyCap('pick'), true)"
		@click="emit('toggle')">
		<AppIcon :name="props.pressed ? 'flagPick' : 'flagOutline'" />
		<span>{{ t('honeycomb', 'Pick') }}</span>
	</button>
</template>

<style scoped>
.pick-toggle {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--default-grid-baseline);
	min-width: 44px;
	min-height: 44px;
	margin: 0;
	padding: 0 10px;
	border: 1px solid var(--honeycomb-pick-fill);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-success-text, var(--honeycomb-pick-fill));
	cursor: pointer;
}

.pick-toggle[aria-pressed='true'] {
	background: var(--honeycomb-pick-fill);
	color: #fff;
	font-weight: bold;
}

.pick-toggle:hover:not([aria-disabled='true'], [aria-pressed='true']) {
	background: var(--color-background-hover);
}
</style>
