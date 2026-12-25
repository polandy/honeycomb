<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicateFile, DuplicateGroup } from '../logic/duplicates.ts'

import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import SmallPicture from './SmallPicture.vue'
import { copiesText, groupLine, savesText, tierText } from '../duplicates/duplicates-text.ts'
import { copyPhoto, useCachedThumbs } from '../edit/thumb-edits.ts'
import { keeperName, leadFile, needsDecision, shownCopy } from '../logic/duplicates.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	group: DuplicateGroup
	imageUrl: (file: DuplicateFile) => string
	/** Whether this is the group shown in the detail. */
	open?: boolean
	/** Whether the group has a tick for the batch; none while removing is off. */
	selectable?: boolean
	/** Whether the group is ticked and whether a batch may take it. */
	selected?: boolean
	batchable?: boolean
}>()

const emit = defineEmits<{
	/** The row is chosen: show the group's copies. */
	open: []
	/** The tick changed. */
	select: [ticked: boolean]
}>()

const selectLabel = computed(() => t('honeycomb', 'Select group {name}', { name: keeperName(props.group) ?? '' }, undefined, PLAIN_TEXT))
const lead = computed(() => leadFile(shownCopy(props.group)))
const thumbOf = useCachedThumbs(() => [copyPhoto(shownCopy(props.group))].filter((photo) => photo !== null))
</script>

<template>
	<li class="duplicate-row" :class="{ 'duplicate-row--open': props.open, 'duplicate-row--selectable': props.selectable }" :data-duplicate-group="props.group.id">
		<input
			v-if="props.selectable"
			type="checkbox"
			class="duplicate-row__select"
			data-duplicate-select
			:checked="props.selected"
			v-bind="blockedTip(selectLabel, props.batchable ? null : t('honeycomb', 'This group needs your decision first'))"
			:aria-label="selectLabel"
			@change="emit('select', ($event.target as HTMLInputElement).checked)">
		<SmallPicture
			v-if="lead !== null"
			class="duplicate-row__thumb"
			loading="lazy"
			:src="props.imageUrl(lead)"
			:thumb="thumbOf(lead.fileId)" />
		<div class="duplicate-row__text">
			<div class="duplicate-row__facts">
				<span class="duplicate-row__chip" :class="`duplicate-row__chip--${props.group.tier}`">
					<AppIcon :name="props.group.tier === 'exact' ? 'check' : 'compare'" />
					{{ tierText(props.group.tier) }}
				</span>
				<span>{{ copiesText(props.group.copies.length) }}</span>
				<span v-if="props.group.savedBytes !== null">{{ savesText(props.group.savedBytes) }}</span>
			</div>
			<div class="duplicate-row__line" :class="{ 'duplicate-row__line--open': needsDecision(props.group) }">
				<AppIcon v-if="needsDecision(props.group)" name="warn" />
				{{ groupLine(props.group) }}
			</div>
			<button
				type="button"
				class="duplicate-row__open"
				data-duplicate-open
				:aria-expanded="props.open"
				v-bind="tip(t('honeycomb', 'Open the group'))"
				@click="emit('open')">
				<span class="hidden-visually">{{ t('honeycomb', 'Open the group') }}</span>
			</button>
		</div>
	</li>
</template>

<style scoped>
.duplicate-row {
	display: grid;
	grid-template-columns: 56px 1fr;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
	padding: var(--default-grid-baseline);
	border-radius: var(--border-radius-large);
	list-style: none;
}

.duplicate-row--selectable {
	grid-template-columns: var(--default-clickable-area) 56px 1fr;
}

.duplicate-row__select {
	width: var(--default-clickable-area);
	height: var(--default-clickable-area);
	margin: 0;
	position: relative;
	z-index: 1;
}

.duplicate-row__thumb {
	width: 56px;
	height: 56px;
	object-fit: cover;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.duplicate-row {
	position: relative;
}

.duplicate-row--open {
	background: var(--color-background-hover);
}

.duplicate-row__open {
	position: absolute;
	inset: 0;
	border: 0;
	border-radius: inherit;
	background: transparent;
	cursor: pointer;
}

/* The global button states would paint a solid layer over the row's content. */
.duplicate-row .duplicate-row__open,
.duplicate-row .duplicate-row__open:hover,
.duplicate-row .duplicate-row__open:focus,
.duplicate-row .duplicate-row__open:focus-visible,
.duplicate-row .duplicate-row__open:active,
.duplicate-row .duplicate-row__open[aria-expanded='true'] {
	background: transparent !important;
}

.duplicate-row__text {
	min-width: 0;
}

.duplicate-row__facts {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}

.duplicate-row__chip {
	display: inline-flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-pill);
	font-weight: bold;
}

.duplicate-row__chip--exact {
	color: var(--color-success-text);
	border-color: var(--color-success);
}

.duplicate-row__line {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	overflow-wrap: anywhere;
}

.duplicate-row__line--open {
	color: var(--color-warning-text);
	font-weight: bold;
}
</style>
