<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { MoveCopy } from '../trip-move-plan.ts'

import { computed } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import SmallPicture from '../../components/SmallPicture.vue'
import { useCachedThumbs } from '../../edit/thumb-edits.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { thumbnailUrl, thumbPhoto } from '../copy-picture.ts'
import { copyTickText, stayedReasonText } from '../selection-folders-move-text.ts'
import { chipText } from '../selection-folders-text.ts'
import { leadOf, TICKED_CLASSES } from '../trip-move-plan.ts'

const props = defineProps<{
	/** The edited and DNG only copies of one selection folder. */
	copies: readonly MoveCopy[]
}>()

const emit = defineEmits<{
	/** Ticks copies or takes their ticks out (SELFOLDERS-006.13). */
	tick: [leadIds: readonly number[], on: boolean]
}>()

const rows = computed(() => props.copies.map((copy) => {
	const photo = leadOf(copy.verdict)!
	return { ...copy, photo, name: photo.path.slice(photo.path.lastIndexOf('/') + 1), reason: stayedReasonText(copy.verdict) }
}))
const groups = computed(() => TICKED_CLASSES.map((copyClass) => {
	const own = rows.value.filter((row) => row.verdict.copyClass === copyClass)
	const ticked = own.filter((row) => row.ticked).length
	return { copyClass, rows: own, all: ticked === own.length, some: ticked > 0 && ticked < own.length, label: chipText(copyClass, own.length) }
}).filter((group) => group.rows.length > 0))
const thumbOf = useCachedThumbs(() => rows.value.map((row) => thumbPhoto(row.photo, row.verdict.facts.sidecars)))
</script>

<template>
	<div class="move-copies">
		<fieldset v-for="group in groups" :key="group.copyClass" class="move-copies__group">
			<legend class="hidden-visually">
				{{ group.label }}
			</legend>
			<div class="move-copies__class" :data-move-class="group.copyClass">
				<NcCheckboxRadioSwitch
					:modelValue="group.all"
					:indeterminate="group.some"
					v-bind="tip(group.label)"
					@update:modelValue="emit('tick', group.rows.map((row) => row.leadId), !group.all)">
					{{ group.label }}
				</NcCheckboxRadioSwitch>
			</div>
			<ul class="move-copies__rows">
				<li v-for="row in group.rows" :key="row.leadId" :data-move-copy="row.leadId">
					<NcCheckboxRadioSwitch
						:modelValue="row.ticked"
						v-bind="tip(copyTickText(row.name))"
						@update:modelValue="(on: boolean) => emit('tick', [row.leadId], on)">
						<span class="move-copies__photo">
							<SmallPicture
								class="move-copies__thumb"
								loading="lazy"
								:src="thumbnailUrl(row.photo)"
								:thumb="thumbOf(row.leadId)" />
							<span class="move-copies__text">
								<span>{{ row.name }}</span>
								<span class="move-copies__reason">{{ row.reason }}</span>
							</span>
						</span>
					</NcCheckboxRadioSwitch>
				</li>
			</ul>
		</fieldset>
	</div>
</template>

<style scoped>
.move-copies {
	display: grid;
	gap: 8px;
	min-width: 0;
}

.move-copies__group {
	min-width: 0;
	margin: 0;
	padding: 0;
	border: none;
}

.move-copies__class {
	font-weight: 600;
}

.move-copies__rows {
	list-style: none;
	margin: 0;
	padding: 0;
}

/* The whole row takes the tap, not only its text. */
.move-copies__rows :deep(.checkbox-content) {
	max-width: 100%;
}

.move-copies__photo {
	display: grid;
	grid-template-columns: 72px minmax(0, 1fr);
	align-items: center;
	gap: 8px;
}

.move-copies__thumb {
	width: 100%;
	aspect-ratio: 3 / 2;
	object-fit: cover;
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-dark);
}

.move-copies__text {
	display: grid;
	overflow-wrap: anywhere;
}

.move-copies__reason {
	font-size: var(--font-size-small, 13px);
	color: var(--color-text-maxcontrast);
}
</style>
