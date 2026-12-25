<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts" generic="Id extends string">
import type { IconName } from '../components/AppIcon.vue'

import { useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from '../components/AppIcon.vue'
import { listStep } from '../logic/roving-keys.ts'
import { ROVING_ITEM } from '../shared/roving-focus.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** What is chosen here, the group's name. */
	label: string
	choices: readonly { readonly id: Id, readonly label: string, readonly tip: string, readonly icon?: IconName }[]
	chosen: Id
}>()

const emit = defineEmits<{ 'update:chosen': [id: Id] }>()

const group = useTemplateRef<HTMLElement>('choiceGroup')

/** Hands on another choice than the one there is. */
function choose(id: Id) {
	if (id !== props.chosen) {
		emit('update:chosen', id)
	}
}

/** Moves the focus along the choices and picks the one it reaches, as a radio group does. */
function onKeydown(event: KeyboardEvent) {
	const next = listStep(event.key, props.choices.findIndex(({ id }) => id === props.chosen), props.choices.length)
	if (next !== null) {
		event.preventDefault()
		choose(props.choices[next]!.id)
		group.value?.querySelectorAll<HTMLElement>(`[${ROVING_ITEM}]`)[next]?.focus()
	}
}
</script>

<template>
	<div
		ref="choiceGroup"
		class="export-choice honeycomb-segment"
		role="radiogroup"
		:aria-label="props.label"
		@keydown="onKeydown">
		<NcButton
			v-for="each in props.choices"
			:key="each.id"
			class="export-choice__button"
			role="radio"
			:variant="each.id === props.chosen ? 'secondary' : 'tertiary'"
			:aria-checked="each.id === props.chosen ? 'true' : 'false'"
			:tabindex="each.id === props.chosen ? 0 : -1"
			v-bind="{ [ROVING_ITEM]: '', ...tip(each.tip) }"
			@click="choose(each.id)">
			<template v-if="each.icon !== undefined" #icon>
				<AppIcon :name="each.icon" />
			</template>
			{{ each.label }}
		</NcButton>
	</div>
</template>

<style scoped>
.export-choice {
	/* A column of its own for each choice there may be, so one that is added moves no other. */
	display: grid;
	grid-auto-columns: minmax(0, 1fr);
	grid-auto-flow: column;
}

.export-choice__button {
	width: 100%;
	min-width: 0;
	font-weight: normal;
}

/* Two classes outrank the button's own padding, so "Original" and "2560 px" are whole on a phone. */
.export-choice .export-choice__button {
	padding-inline: var(--default-grid-baseline);
}
</style>
