<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { tip } from '../shared/tooltip-flow.ts'
import { CHANGE } from './edit-rows.ts'
import { savingText } from './edit-text.ts'

const props = defineProps<{
	label: string
	/** The names to choose from; the value of one is its place. */
	names: readonly string[]
	value: number
	/** Whether a save runs: the choice stays readable, but cannot be changed. */
	disabled: boolean
}>()

const emit = defineEmits<{
	change: [value: number]
}>()

/** One entry of the list. */
interface Choice {
	readonly value: number
	readonly label: string
}

const choices = computed<Choice[]>(() => props.names.map((label, value) => ({ value, label })))
const chosen = computed(() => choices.value[props.value] ?? null)

/** Takes a choice that differs from the current one. */
function choose(choice: Choice | null) {
	if (choice !== null && choice.value !== props.value && !props.disabled) {
		emit(CHANGE, choice.value)
	}
}
</script>

<template>
	<div
		class="edit-select-row"
		role="group"
		:aria-label="props.label"
		:aria-disabled="props.disabled ? 'true' : undefined"
		v-bind="tip(props.disabled ? savingText() : props.label)">
		<span class="edit-select-row__label" aria-hidden="true">{{ props.label }}</span>
		<NcSelect
			class="edit-select-row__select"
			:modelValue="chosen"
			:options="choices"
			:ariaLabelCombobox="props.label"
			:clearable="false"
			:searchable="false"
			:disabled="props.disabled"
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
</style>
