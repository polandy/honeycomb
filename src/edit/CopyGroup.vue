<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The name of the group or the setting. */
	label: string
	/** Whether all, some or none of it is checked. */
	state: 'all' | 'some' | 'none'
	/** The count of a group or the value of a setting; empty for none. */
	detail: string
	/** Whether the value is away from neutral. */
	changed?: boolean
	/** Whether a chevron opens the group's settings. */
	opens?: boolean
}>()

const emit = defineEmits<{
	toggle: []
	/** Enter on the row. */
	confirm: []
	/** The chevron. */
	open: []
}>()

const CHECKED = { all: 'true', some: 'mixed', none: 'false' } as const
const checked = computed(() => CHECKED[props.state])
</script>

<template>
	<div class="copy-group">
		<button
			type="button"
			role="checkbox"
			class="copy-group__check"
			:aria-checked="checked"
			v-bind="tip(props.label)"
			@click="emit('toggle')"
			@keydown.enter.prevent="emit('confirm')">
			<span class="copy-group__box" :data-state="props.state" aria-hidden="true">
				<AppIcon v-if="props.state !== 'none'" :name="props.state === 'all' ? 'check' : 'minus'" />
			</span>
			<span class="copy-group__label">{{ props.label }}</span>
			<span v-if="props.detail !== ''" class="copy-group__detail" :class="{ 'copy-group__detail--changed': props.changed }">{{ props.detail }}</span>
		</button>
		<button
			v-if="props.opens"
			type="button"
			class="copy-group__open"
			:aria-label="t('honeycomb', 'Choose the settings of {group}', { group: props.label })"
			v-bind="tip(t('honeycomb', 'Choose the settings of {group}', { group: props.label }))"
			@click="emit('open')">
			<AppIcon name="chevronRight" />
		</button>
	</div>
</template>

<style scoped>
.copy-group {
	display: flex;
	align-items: stretch;
	min-height: calc(var(--default-grid-baseline) * 12);
	border-bottom: 1px solid var(--color-border);
}

.copy-group:last-child {
	border-bottom: 0;
}

/* Under the row, as Nextcloud styles every plain button more strongly than one class. */
.copy-group .copy-group__check,
.copy-group .copy-group__open {
	display: flex;
	align-items: center;
	margin: 0;
	border: 0;
	border-radius: var(--border-radius-element);
	background-color: transparent;
	color: var(--color-main-text);
	font: inherit;
	font-weight: normal;
	cursor: pointer;
}

.copy-group .copy-group__check {
	flex: 1;
	gap: calc(var(--default-grid-baseline) * 3);
	min-width: 0;
	padding: 0 calc(var(--default-grid-baseline) * 2);
	text-align: start;
}

.copy-group .copy-group__open {
	justify-content: center;
	flex: none;
	width: calc(var(--default-grid-baseline) * 11);
	padding: 0;
	color: var(--color-text-maxcontrast);
}

.copy-group .copy-group__check:hover,
.copy-group .copy-group__open:hover {
	background-color: var(--color-background-hover);
}

.copy-group .copy-group__check:focus-visible,
.copy-group .copy-group__open:focus-visible {
	outline: 2px solid var(--color-main-text);
	outline-offset: -2px;
}

.copy-group__box {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: none;
	box-sizing: border-box;
	width: 22px;
	height: 22px;
	border: 2px solid var(--color-text-maxcontrast);
	border-radius: var(--border-radius-small);
}

.copy-group__box:not([data-state='none']) {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.copy-group__box :deep(svg) {
	width: 16px;
	height: 16px;
}

.copy-group__label {
	flex: 1;
	min-width: 0;
}

.copy-group__detail {
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
	font-variant-numeric: tabular-nums;
}

.copy-group__detail--changed {
	color: var(--color-main-text);
}
</style>
