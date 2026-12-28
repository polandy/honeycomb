<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TurnDirection } from '../logic/orientation.ts'
import type { AspectId } from './crop-shape.ts'

import { useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGlyph from './EditGlyph.vue'
import EditSlider from './EditSlider.vue'
import { listStep } from '../logic/roving-keys.ts'
import { t } from '../shared/l10n.ts'
import { ROVING_ITEM } from '../shared/roving-focus.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { ASPECTS, STRAIGHTEN } from './crop-shape.ts'
import { aspectText, aspectTip } from './edit-text.ts'

const props = defineProps<{
	/** The picked chip. */
	aspect: AspectId
	/** The angle of the crop in degrees. */
	angle: number
	/** Why nothing can change now, null while it can. */
	waitText: string | null
}>()

const emit = defineEmits<{
	pickAspect: [aspect: AspectId]
	/** Turns the frame from lying to upright or back. */
	swap: []
	gestureStart: []
	straighten: [angle: number]
	gestureEnd: []
	turn: [direction: TurnDirection]
	flip: []
	reset: []
}>()

const chips = useTemplateRef<HTMLElement>('chipGroup')
/** The tooltip of a control, which says why it cannot run. */
const tipOf = (label: string) => tip(props.waitText ?? label)
/** What a control carries while nothing can change. */
const blocked = () => (props.waitText === null ? undefined : true)

/** Runs a control while the edit can change. */
function run(act: () => void) {
	if (props.waitText === null) {
		act()
	}
}

/** Moves the focus along the chips and picks the one it reaches, as a radio group does. */
function onKeydown(event: KeyboardEvent) {
	const from = ASPECTS.indexOf(props.aspect)
	const next = listStep(event.key, from, ASPECTS.length)
	if (next === null) {
		return
	}
	event.preventDefault()
	if (next !== from) {
		run(() => {
			emit('pickAspect', ASPECTS[next]!)
			chips.value?.querySelectorAll<HTMLElement>(`[${ROVING_ITEM}]`)[next]?.focus()
		})
	}
}
</script>

<template>
	<div class="crop-tools">
		<div class="crop-tools__chips">
			<div
				ref="chipGroup"
				class="crop-tools__group"
				role="radiogroup"
				:aria-label="t('honeycomb', 'Aspect ratio')"
				@keydown="onKeydown">
				<NcButton
					v-for="each in ASPECTS"
					:key="each"
					class="crop-tools__button"
					role="radio"
					:variant="each === props.aspect ? 'secondary' : 'tertiary'"
					:aria-checked="each === props.aspect ? 'true' : 'false'"
					:aria-disabled="blocked()"
					:tabindex="each === props.aspect ? 0 : -1"
					v-bind="{ [ROVING_ITEM]: '', ...tipOf(aspectTip(each)) }"
					@click="run(() => emit('pickAspect', each))">
					{{ aspectText(each) }}
				</NcButton>
			</div>
			<NcButton
				variant="tertiary"
				:aria-label="t('honeycomb', 'Swap upright and landscape')"
				:aria-disabled="blocked()"
				v-bind="tipOf(t('honeycomb', 'Swap upright and landscape'))"
				@click="run(() => emit('swap'))">
				<template #icon>
					<EditGlyph name="swap" />
				</template>
			</NcButton>
		</div>
		<EditSlider
			:spec="STRAIGHTEN"
			:value="props.angle"
			:neutral="STRAIGHTEN.neutral"
			:disabled="props.waitText !== null"
			:waitText="props.waitText ?? undefined"
			@change="emit('straighten', $event)"
			@gestureStart="emit('gestureStart')"
			@gestureEnd="emit('gestureEnd')" />
		<div class="crop-tools__actions">
			<NcButton
				class="crop-tools__button"
				variant="tertiary"
				:aria-disabled="blocked()"
				v-bind="tipOf(t('honeycomb', 'Rotate left'))"
				@click="run(() => emit('turn', 'left'))">
				<template #icon>
					<EditGlyph class="crop-tools__mirrored" name="turn" />
				</template>
				{{ t('honeycomb', 'Left') }}
			</NcButton>
			<NcButton
				class="crop-tools__button"
				variant="tertiary"
				:aria-disabled="blocked()"
				v-bind="tipOf(t('honeycomb', 'Rotate right'))"
				@click="run(() => emit('turn', 'right'))">
				<template #icon>
					<EditGlyph name="turn" />
				</template>
				{{ t('honeycomb', 'Right') }}
			</NcButton>
			<NcButton
				class="crop-tools__button"
				variant="tertiary"
				:aria-disabled="blocked()"
				v-bind="tipOf(t('honeycomb', 'Flip left to right'))"
				@click="run(() => emit('flip'))">
				<template #icon>
					<EditGlyph name="flip" />
				</template>
				{{ t('honeycomb', 'Flip') }}
			</NcButton>
			<NcButton
				class="crop-tools__button"
				variant="tertiary"
				:aria-disabled="blocked()"
				v-bind="tipOf(t('honeycomb', 'Take the crop and the angle away'))"
				@click="run(() => emit('reset'))">
				{{ t('honeycomb', 'Reset crop') }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped>
.crop-tools {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
	padding-block: var(--default-grid-baseline);
}

/* One row in the sheet, which scrolls, as in the mockup. */
.crop-tools__chips {
	display: flex;
	gap: var(--default-grid-baseline);
	overflow-x: auto;
	scrollbar-width: thin;
}

.crop-tools__chips > *,
.crop-tools__group > * {
	flex: none;
}

.crop-tools__group,
.crop-tools__actions {
	display: flex;
	gap: var(--default-grid-baseline);
}

.crop-tools__actions {
	flex-wrap: wrap;
}

/* The side panel shows every chip, so the row wraps (EDIT-005.10). */
.edit-panel--panel .crop-tools__chips {
	flex-wrap: wrap;
	align-items: flex-start;
}

.edit-panel--panel .crop-tools__group {
	flex: 1 1 0;
	flex-wrap: wrap;
	min-width: 0;
}

.crop-tools .crop-tools__button {
	border: 1px solid var(--color-border-maxcontrast);
	font-size: var(--font-size-small);
	font-weight: normal;
}

.crop-tools [aria-disabled='true'] {
	opacity: 0.5;
}

.crop-tools__mirrored {
	transform: scaleX(-1);
}

/* The sheet of a 360 px phone holds one row of actions; a second one would lie below its edge. */
@media (max-width: 400px) {
	.crop-tools .crop-tools__actions .crop-tools__button {
		padding-inline: calc(var(--default-grid-baseline) * 2);
	}

	.crop-tools .crop-tools__actions :deep(.button-vue__icon) {
		min-width: 0;
		width: calc(var(--default-grid-baseline) * 7);
	}
}

@media (pointer: coarse) {
	.crop-tools__chips {
		scrollbar-width: none;
	}
}
</style>
