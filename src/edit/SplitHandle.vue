<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import EditGlyph from './EditGlyph.vue'
import { splitAt } from '../logic/edit/compare.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The divider's share of the photo at fit, 0 to 1. */
	position: number
	/** Where the divider stands on the stage, in CSS pixels. */
	x: number
	/** The part of the stage the photo covers. */
	box: { readonly left: number, readonly right: number, readonly top: number, readonly bottom: number }
	/** The width of the photo at fit, which a drag is measured against. */
	width: number
	/** Out of sight but still focusable, while *Before* is held. */
	away?: boolean
	/** Whether *Before* is named at the bottom, as the info overlay has the top. */
	beforeLow?: boolean
}>()

const emit = defineEmits<{ slide: [position: number] }>()

const STEP = 0.02
const BIG_STEP = 0.1
/** Which way a key goes, and whether to an end. */
const DIRECTIONS: Readonly<Record<string, -1 | 1>> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }
const ENDS: Readonly<Record<string, number>> = { Home: 0, End: 1 }

const percent = computed(() => Math.round(props.position * 100))
const label = () => t('honeycomb', 'Before and after divider')

/** Moves to a position, rounded so that steps add up to whole percents. */
const moveTo = (position: number) => emit('slide', splitAt(Math.round(position * 1000) / 1000, 1))

/** The arrows step, Home and End go to the ends. */
function onKeyDown(event: KeyboardEvent) {
	const direction = DIRECTIONS[event.key]
	const end = ENDS[event.key]
	if (direction === undefined && end === undefined) {
		return
	}
	event.preventDefault()
	moveTo(end ?? props.position + direction! * (event.shiftKey ? BIG_STEP : STEP))
}

let from: { x: number, position: number } | null = null

/** Keeps the pointer for the drag, which counts from where it went down. */
function onPointerDown(event: PointerEvent) {
	if (event.currentTarget instanceof HTMLElement) {
		event.currentTarget.setPointerCapture?.(event.pointerId)
	}
	from = { x: event.clientX, position: props.position }
}

/** Moves the divider by the share of the photo the pointer crossed. */
function onPointerMove(event: PointerEvent) {
	if (from !== null && props.width > 0) {
		moveTo(from.position + (event.clientX - from.x) / props.width)
	}
}
const onPointerEnd = () => void (from = null)
</script>

<template>
	<div class="split-handle" :class="{ 'split-handle--away': props.away }" data-over-photo>
		<span
			v-if="props.x > props.box.left"
			class="split-handle__label split-handle__label--before"
			:class="{ 'split-handle__label--low': props.beforeLow }"
			:style="{ left: `${props.box.left}px`, top: `${props.beforeLow ? props.box.bottom : props.box.top}px` }">{{ t('honeycomb', 'Before') }}</span>
		<span
			v-if="props.x < props.box.right"
			class="split-handle__label split-handle__label--after"
			:style="{ left: `${props.box.right}px`, top: `${props.box.top}px` }">{{ t('honeycomb', 'After') }}</span>
		<div
			class="split-handle__line"
			role="slider"
			tabindex="0"
			aria-orientation="horizontal"
			aria-valuemin="0"
			aria-valuemax="100"
			:aria-valuenow="percent"
			:aria-label="label()"
			:style="{ left: `${props.x}px`, top: `${props.box.top}px`, height: `${props.box.bottom - props.box.top}px` }"
			v-bind="tip(label(), undefined, true)"
			@keydown="onKeyDown"
			@pointerdown="onPointerDown"
			@pointermove="onPointerMove"
			@pointerup="onPointerEnd"
			@pointercancel="onPointerEnd">
			<span class="split-handle__grip">
				<EditGlyph name="split" />
			</span>
		</div>
	</div>
</template>

<style scoped>
/* Not `visibility`, which would drop the divider's focus. */
.split-handle--away {
	opacity: 0;
	pointer-events: none;
}

.split-handle__label {
	position: absolute;
	margin: calc(var(--default-grid-baseline) * 2);
	padding: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-pill, 100px);
	background: var(--honeycomb-photo-shade);
	color: var(--honeycomb-stage-text);
	font-size: var(--font-size-small, 13px);
	pointer-events: none;
}

.split-handle__label--after {
	transform: translateX(calc(-100% - var(--default-grid-baseline) * 4));
}

.split-handle__label--low {
	transform: translateY(calc(-100% - var(--default-grid-baseline) * 4));
}

/* 44 px to grab, 2 px to see. */
.split-handle__line {
	position: absolute;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	margin-inline-start: -22px;
	cursor: ew-resize;
	touch-action: none;
}

.split-handle__line:focus-visible {
	outline: 2px solid var(--honeycomb-stage-text);
	outline-offset: -2px;
}

.split-handle__line::before {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 21px;
	width: 2px;
	background: var(--honeycomb-stage-text);
	content: '';
}

.split-handle__grip {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	border-radius: 50%;
	background: var(--honeycomb-stage-text);
	color: var(--honeycomb-photo-shade);
}
</style>
