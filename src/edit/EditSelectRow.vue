<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, onMounted, onUpdated, useTemplateRef } from 'vue'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { tip } from '../shared/tooltip-flow.ts'
import { setAriaDisabled } from './aria-disabled.ts'
import { CHANGE } from './edit-rows.ts'
import { savingText } from './edit-text.ts'

const props = defineProps<{
	label: string
	/** The names to choose from; the value of one is its place. */
	names: readonly string[]
	value: number
	/** Whether a save runs: the choice stays readable, but cannot be changed. */
	disabled: boolean
	/** Why nothing can change now, in the tooltips; a running save by default. */
	waitText?: string | undefined
}>()

const emit = defineEmits<{
	change: [value: number]
}>()

/** One entry of the list. */
interface Choice {
	readonly value: number
	readonly label: string
}

/** The keys that open the list. */
const OPENING_KEYS: readonly string[] = ['ArrowDown', 'ArrowUp', 'Enter', ' ']

const root = useTemplateRef('selectRow')
const choices = computed<Choice[]>(() => props.names.map((label, value) => ({ value, label })))
const chosen = computed(() => choices.value[props.value] ?? null)

/** Takes a choice that differs from the current one. */
function choose(choice: Choice | null) {
	if (choice !== null && choice.value !== props.value && !props.disabled) {
		emit(CHANGE, choice.value)
	}
}

/** Keeps a press or a key from opening the list while a save runs; its focus and other keys stay. */
function guardOpening(event: MouseEvent | KeyboardEvent) {
	if (!props.disabled) {
		return
	}
	if (!(event instanceof KeyboardEvent)) {
		event.stopPropagation()
	} else if (OPENING_KEYS.includes(event.key)) {
		event.stopPropagation()
		event.preventDefault()
	}
}

/** Tells the combobox itself: NcSelect passes no attribute on to it, and its `disabled` would take the focus away. */
function markCombobox() {
	setAriaDisabled(root.value?.querySelector('[role="combobox"]'), props.disabled)
}

onMounted(markCombobox)
onUpdated(markCombobox)
</script>

<template>
	<div
		ref="selectRow"
		class="edit-select-row"
		:class="{ 'edit-select-row--disabled': props.disabled }"
		role="group"
		:aria-label="props.label"
		:aria-disabled="props.disabled ? 'true' : undefined"
		v-bind="tip(props.disabled ? props.waitText ?? savingText() : props.label)"
		@mousedown.capture="guardOpening"
		@keydown.capture="guardOpening">
		<span class="edit-select-row__label" aria-hidden="true">{{ props.label }}</span>
		<NcSelect
			class="edit-select-row__select"
			:modelValue="chosen"
			:options="choices"
			:ariaLabelCombobox="props.label"
			:clearable="false"
			:searchable="false"
			:dropdownShouldOpen="({ open }: { open: boolean }) => open && !props.disabled"
			@update:modelValue="choose" />
	</div>
</template>

<style scoped>
.edit-select-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 2);
	min-height: calc(var(--default-grid-baseline) * 11);
	font-size: var(--font-size-small);
}

.edit-select-row__label {
	white-space: nowrap;
}

.edit-select-row .edit-select-row__select {
	flex: 0 1 calc(var(--default-grid-baseline) * 45);
	min-width: 0;
	margin: 0;
}

.edit-select-row--disabled .edit-select-row__select {
	opacity: 0.5;
}
</style>
