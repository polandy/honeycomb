<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeFolderEnd } from '../loupe/photo-loupe-props.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import BusyButton from './BusyButton.vue'
import { FOLDER_TREE_READ } from '../browse/browse-tree-flow.ts'
import { neighbourName } from '../logic/end-summary.ts'
import { MARK } from '../loupe/end-card-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	end: LoupeFolderEnd
}>()

const emit = defineEmits<{
	previous: []
	next: []
	grid: []
	back: []
	markDone: []
	markDoneNext: []
	reopen: []
}>()

/** The write button pressed last, which alone reads *Marking…* while the write runs. */
const pressed = ref<'markDone' | 'markDoneNext' | null>(null)
const busy = (action: 'markDone' | 'markDoneNext') => (props.end.busy ?? false) && pressed.value === action

/** Asks for the write and remembers which button asked. */
function press(action: 'markDone' | 'markDoneNext') {
	pressed.value = action
	if (action === 'markDone') {
		emit('markDone')
	} else {
		emit('markDoneNext')
	}
}

/** Whether the tree is still read, so placeholders stand for every button that depends on it (BROWSE-003.29). */
const reading = computed(() => props.end.unread === FOLDER_TREE_READ.READING)
const offer = computed(() => props.end.offer?.state ?? null)
/** The primary across the card, the same place for every folder (BROWSE-003.24). */
const primary = computed<'markDoneNext' | 'markDone' | 'next' | 'grid'>(() => {
	// A folder whose photos are all decided is still to be marked done.
	if (offer.value !== null && offer.value !== 'done') {
		return props.end.next === null ? 'markDone' : 'markDoneNext'
	}
	return props.end.next === null ? 'grid' : 'next'
})
/** What stands beside *Back to the last photo*: *Mark done*, *Reopen* or *Back to the grid*; null keeps the slot empty. */
const second = computed<'markDone' | 'reopen' | 'grid' | null>(() => {
	if (offer.value === 'done') {
		return 'reopen'
	}
	if (primary.value === 'markDoneNext') {
		return 'markDone'
	}
	return primary.value === 'grid' ? null : 'grid'
})
/** The neighbours' button names, without the words they share with the open folder (BROWSE-003.25). */
const previousName = computed(() => (props.end.previous === null ? '' : neighbourName(props.end.previous, props.end.folder)))
const nextName = computed(() => (props.end.next === null ? '' : neighbourName(props.end.next, props.end.folder)))
</script>

<template>
	<div v-if="props.end.folders" class="end-card-actions">
		<NcButton :aria-label="t('honeycomb', 'Back to the last photo')" v-bind="tip(t('honeycomb', 'Back to the last photo'), keyCap('close'))" @click="emit('back')">
			<span class="end-card-actions__long">{{ t('honeycomb', 'Back to the last photo') }}</span>
			<span class="end-card-actions__short" aria-hidden="true">{{ t('honeycomb', 'Last photo') }}</span>
		</NcButton>
		<NcButton v-bind="tip(t('honeycomb', 'Back to the grid'), keyCap('grid'))" @click="emit('grid')">
			{{ t('honeycomb', 'Back to the grid') }}
		</NcButton>
	</div>
	<div v-else class="end-card-actions">
		<span
			v-if="reading"
			class="end-card-actions__primary end-card-actions__placeholder"
			data-end-placeholder
			aria-hidden="true" />
		<BusyButton
			v-else-if="primary === 'markDoneNext' || primary === 'markDone'"
			class="end-card-actions__primary"
			variant="primary"
			:busyLabel="t('honeycomb', 'Marking…')"
			:busy="busy(primary)"
			v-bind="tip(primary === 'markDone' ? t('honeycomb', 'Mark done') : t('honeycomb', 'Mark done and open next ›'), keyCap('done-next-folder'))"
			@click="press(primary)">
			{{ primary === 'markDone' ? t('honeycomb', 'Mark done') : t('honeycomb', 'Mark done and open next ›') }}
			<kbd aria-hidden="true">{{ keyCap('done-next-folder') }}</kbd>
		</BusyButton>
		<NcButton
			v-else-if="primary === 'next'"
			class="end-card-actions__primary"
			variant="primary"
			v-bind="tip(t('honeycomb', 'Open next folder ›'), keyCap('next-folder'))"
			@click="emit('next')">
			{{ t('honeycomb', 'Open next folder ›') }}
			<kbd aria-hidden="true">{{ keyCap('next-folder') }}</kbd>
		</NcButton>
		<NcButton
			v-else
			class="end-card-actions__primary"
			variant="primary"
			v-bind="tip(t('honeycomb', 'Back to the grid'), keyCap('grid'))"
			@click="emit('grid')">
			{{ t('honeycomb', 'Back to the grid') }}
		</NcButton>
		<span
			v-if="reading"
			class="end-card-actions__slot end-card-actions__slot--button end-card-actions__placeholder"
			data-end-placeholder
			aria-hidden="true" />
		<BusyButton
			v-else-if="second === 'markDone'"
			:busyLabel="t('honeycomb', 'Marking…')"
			:busy="busy('markDone')"
			v-bind="tip(t('honeycomb', 'Mark done'))"
			@click="press('markDone')">
			{{ t('honeycomb', 'Mark done') }}
		</BusyButton>
		<NcButton v-else-if="second === 'reopen'" v-bind="tip(t('honeycomb', 'Reopen'))" @click="emit('reopen')">
			{{ t('honeycomb', 'Reopen') }}
		</NcButton>
		<NcButton v-else-if="second === 'grid'" v-bind="tip(t('honeycomb', 'Back to the grid'), keyCap('grid'))" @click="emit('grid')">
			{{ t('honeycomb', 'Back to the grid') }}
		</NcButton>
		<span v-else class="end-card-actions__slot end-card-actions__slot--button" aria-hidden="true" />
		<NcButton :aria-label="t('honeycomb', 'Back to the last photo')" v-bind="tip(t('honeycomb', 'Back to the last photo'), keyCap('close'))" @click="emit('back')">
			<span class="end-card-actions__long">{{ t('honeycomb', 'Back to the last photo') }}</span>
			<span class="end-card-actions__short" aria-hidden="true">{{ t('honeycomb', 'Last photo') }}</span>
		</NcButton>
		<NcButton
			v-if="props.end.previous !== null"
			class="end-card-actions__folder"
			v-bind="tip(props.end.previous, keyCap('previous-folder'))"
			@click="emit('previous')">
			<span class="end-card-actions__label">
				<span><span aria-hidden="true">{{ `${MARK.previous} ` }}</span>{{ t('honeycomb', 'Previous folder') }}</span>
				<kbd aria-hidden="true">{{ keyCap('previous-folder') }}</kbd>
			</span>
			<span class="end-card-actions__name" aria-hidden="true">{{ previousName }}</span>
			<span class="hidden-visually">{{ props.end.previous }}</span>
		</NcButton>
		<span
			v-else
			class="end-card-actions__slot"
			:class="{ 'end-card-actions__placeholder': reading }"
			:data-end-placeholder="reading || undefined"
			aria-hidden="true" />
		<NcButton
			v-if="props.end.next !== null"
			class="end-card-actions__folder end-card-actions__folder--next"
			v-bind="tip(props.end.next, keyCap('next-folder'))"
			@click="emit('next')">
			<span class="end-card-actions__label">
				<span>{{ t('honeycomb', 'Next folder') }}<span aria-hidden="true">{{ ` ${MARK.next}` }}</span></span>
				<kbd aria-hidden="true">{{ keyCap('next-folder') }}</kbd>
			</span>
			<span class="end-card-actions__name" aria-hidden="true">{{ nextName }}</span>
			<span class="hidden-visually">{{ props.end.next }}</span>
		</NcButton>
		<span
			v-else
			class="end-card-actions__slot"
			:class="{ 'end-card-actions__placeholder': reading }"
			:data-end-placeholder="reading || undefined"
			aria-hidden="true" />
	</div>
</template>

<style scoped>
/* One primary row, then rows of two equal columns; an absent button keeps its slot (BROWSE-003.24). */
.end-card-actions {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: calc(2 * var(--default-grid-baseline));
	--default-clickable-area: 44px;
	/* The primary stands out by height; a folder button holds its label and the folder's name. */
	--end-card-primary-height: calc(var(--default-clickable-area) + 2 * var(--default-grid-baseline));
	--end-card-folder-height: calc(var(--default-clickable-area) + 3 * var(--default-grid-baseline));
}

.end-card-actions > * {
	width: 100%;
	min-width: 0;
}

.end-card-actions .end-card-actions__primary {
	grid-column: 1 / -1;
	min-height: var(--end-card-primary-height);
}

.end-card-actions__slot {
	min-height: var(--end-card-folder-height);
}

/* The slot beside *Back to the last photo* is as high as that button. */
.end-card-actions__slot--button {
	min-height: var(--default-clickable-area);
}

.end-card-actions__placeholder {
	border-radius: var(--border-radius-element);
	background-color: var(--color-background-dark);
}

.end-card-actions .end-card-actions__folder {
	min-height: var(--end-card-folder-height);
	height: auto;
}

.end-card-actions__folder :deep(.button-vue__wrapper),
.end-card-actions__folder :deep(.button-vue__text) {
	display: block;
	width: 100%;
	min-width: 0;
}

.end-card-actions__label {
	display: flex;
	justify-content: space-between;
	gap: calc(1.5 * var(--default-grid-baseline));
	font-size: 0.85em;
	font-weight: normal;
}

.end-card-actions__folder--next .end-card-actions__label {
	flex-direction: row-reverse;
}

.end-card-actions__name {
	display: block;
	overflow: hidden;
	text-align: start;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.end-card-actions__folder--next .end-card-actions__name {
	text-align: end;
}

kbd {
	margin-inline-start: var(--default-grid-baseline);
	border-color: currentColor;
	background: transparent;
	color: inherit;
	font-size: 12px;
}

.end-card-actions__short {
	display: none;
}

/* Keys show on a keyboard device only. */
@media not ((hover: hover) and (pointer: fine)) {
	kbd {
		display: none;
	}
}

@media (max-width: 599px) {
	.end-card-actions__long {
		display: none;
	}

	.end-card-actions__short {
		display: inline;
	}
}
</style>
