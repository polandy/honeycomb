<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	text: string
	/** Whether the phone's magnifier turned the first toolbar row into the field. */
	fieldOpen: boolean
	/** Whether `/` asked for the focus (KEYS-001.14). */
	focusAsked: boolean
}>()

const emit = defineEmits<{
	'update:text': [text: string]
	submit: []
	/** Esc: stops a running search, else closes it (SEARCH-002.5). */
	escape: []
	clear: []
	openField: []
	/** The field took the focus it was asked for. */
	focused: []
	/** Down: the first result takes the focus (SEARCH-003.10). */
	down: []
}>()

const input = useTemplateRef<HTMLInputElement>('input')

// The magnifier hands the keyboard straight to the field (SEARCH-001.2).
watch(() => props.fieldOpen, async (open) => {
	if (open) {
		await nextTick()
		input.value?.focus()
	}
})
watch(() => props.focusAsked, async (asked) => {
	if (asked) {
		await nextTick()
		input.value?.focus()
		emit('focused')
	}
}, { immediate: true })

defineExpose({
	/** Takes the focus back from the results (SEARCH-003.10). */
	focus: () => input.value?.focus(),
})
</script>

<template>
	<div class="search-field" :class="{ 'search-field--open': props.fieldOpen }">
		<button
			type="button"
			class="search-field__open"
			:aria-label="t('honeycomb', 'Search')"
			v-bind="tip(t('honeycomb', 'Search'), keyCap('search'))"
			@click="emit('openField')">
			<AppIcon name="search" />
		</button>
		<div class="search-field__box" role="search">
			<AppIcon name="search" />
			<input
				ref="input"
				class="search-field__input"
				type="search"
				inputmode="search"
				enterkeyhint="search"
				autocomplete="off"
				:value="props.text"
				:placeholder="t('honeycomb', 'Search folders and photos')"
				:aria-label="t('honeycomb', 'Search folders and photos')"
				@input="emit('update:text', ($event.target as HTMLInputElement).value)"
				@keydown.enter="emit('submit')"
				@keydown.esc.prevent="emit('escape')"
				@keydown.down.prevent="emit('down')">
			<kbd v-if="props.text === ''" class="search-field__hint" aria-hidden="true">/</kbd>
			<button
				v-if="props.text !== ''"
				type="button"
				class="search-field__clear"
				:aria-label="t('honeycomb', 'Clear search')"
				v-bind="tip(t('honeycomb', 'Clear search'))"
				@click="emit('clear')">
				<AppIcon name="close" />
			</button>
		</div>
	</div>
</template>

<style scoped>
.search-field {
	display: flex;
	/* The field gives way before the breadcrumb does (GRID-001.34). */
	flex: 1 100 200px;
	min-width: 0;
	max-width: 360px;
}

@media (min-width: 600px) {
	.search-field {
		min-width: 120px;
	}
}

.search-field__open {
	display: none;
}

.search-field__box {
	display: flex;
	flex: 1;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-width: 0;
	min-height: 34px;
	padding-inline: calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
}

.search-field__box:focus-within {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -1px;
}

.search-field__input {
	flex: 1;
	min-width: 0;
	height: auto;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: none;
	outline: none;
	background: transparent;
	color: var(--color-main-text);
	font-size: 14px;
}

/* The box draws the field; the browser's own clear would double Clear search. */
.search-field__hint {
	padding-inline: 5px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-small);
	color: var(--color-text-maxcontrast);
	font-family: var(--font-face-monospace, monospace);
	font-size: 12px;
}

.search-field__input::-webkit-search-cancel-button {
	appearance: none;
}

.search-field__clear,
.search-field__open {
	align-items: center;
	justify-content: center;
	min-width: 34px;
	min-height: 34px;
	margin: 0;
	padding: 0;
	border: none;
	border-radius: var(--border-radius-element);
	background: transparent;
	color: var(--color-main-text);
	cursor: pointer;
}

.search-field__clear {
	display: inline-flex;
	min-width: 28px;
	min-height: 28px;
}

.search-field__clear:focus-visible,
.search-field__open:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

@media (pointer: coarse) {
	.search-field__box,
	.search-field__open {
		min-height: var(--default-clickable-area);
	}

	.search-field__open,
	.search-field__clear {
		min-width: var(--default-clickable-area);
	}
}

/* A phone shows the magnifier; pressed, the field takes the whole first row (SEARCH-001.2). */
@media (max-width: 599px) {
	.search-field {
		flex: none;
		max-width: none;
	}

	.search-field__open {
		display: inline-flex;
	}

	.search-field__box,
	.search-field__hint {
		display: none;
	}

	.search-field--open {
		flex: 1 1 auto;
	}

	.search-field--open .search-field__open {
		display: none;
	}

	.search-field--open .search-field__box {
		display: flex;
	}
}
</style>
