<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ParamSpec } from '../logic/edit/schema.ts'

import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { doubleTaps } from '../logic/double-tap.ts'
import { clampValue } from '../logic/edit/schema.ts'
import { scaleOf } from '../logic/edit/slider-scale.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { CHANGE, GESTURE_END, GESTURE_START } from './edit-rows.ts'
import { paramLabel, savingText, sliderTip, valueText, valueWidth } from './edit-text.ts'

const props = defineProps<{
	spec: ParamSpec
	value: number
	/** The value a double tap returns to and the fill grows from. */
	neutral: number
	/** Whether a save runs or the photo loads: the row stays readable and focusable, but does nothing. */
	disabled: boolean
	/** Why nothing can change now, in the tooltips; a running save by default. */
	waitText?: string | undefined
}>()

const emit = defineEmits<{
	change: [value: number]
	gestureStart: []
	gestureEnd: []
}>()

/** How far a pointer may move, in CSS pixels, before it drags. */
const DRAG_SLOP = 4
/** The steps an arrow key moves with Shift. */
const LARGE_STEP = 10
const MOUSE = 'mouse'
const POINTER_UP = 'pointerup'
const HOME = 'Home'
const END = 'End'
/** The direction each arrow key moves the value in. */
const ARROWS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }

/** The pointer that is down, and the drag it became. */
interface Press {
	readonly id: number
	readonly x: number
	readonly y: number
	drag: { readonly x: number, readonly position: number, value: number } | null
}

const slider = useTemplateRef('sliderInput')
const rail = useTemplateRef('rail')
const taps = doubleTaps()
let press: Press | null = null
let pointerType = MOUSE

const label = computed(() => paramLabel(props.spec))
const text = computed(() => valueText(props.spec, props.value))
const scale = computed(() => scaleOf(props.spec))
const position = computed(() => scale.value.toPosition(props.value))
/** The native range counts the steps of the track, so an uneven scale needs no other control. */
const nativeValue = computed(() => Math.round(position.value * scale.value.steps))
const fill = computed(() => {
	const origin = scale.value.toPosition(props.neutral)
	return { left: `${Math.min(origin, position.value) * 100}%`, width: `${Math.abs(position.value - origin) * 100}%` }
})
const tooltip = computed(() => tip(props.disabled ? props.waitText ?? savingText() : sliderTip(label.value), undefined, true))

/** Sets a value as one gesture. */
function commit(value: number) {
	emit(GESTURE_START)
	emit(CHANGE, value)
	emit(GESTURE_END)
}

/** The value a number of steps away, within the range. */
function stepped(steps: number): number {
	return clampValue(props.spec, props.value + steps * props.spec.step) ?? props.value
}

/** Lets go of the pointer and ends its drag, if it became one. */
function endPress() {
	const dragged = press !== null && press.drag !== null
	press = null
	window.removeEventListener(POINTER_UP, onPointerup, true)
	if (dragged) {
		emit(GESTURE_END)
	}
}

/** A pointer went down anywhere on the row. */
function onPointerdown(event: PointerEvent) {
	pointerType = event.pointerType
	if (props.disabled || !event.isPrimary || event.button !== 0) {
		return
	}
	endPress()
	press = { id: event.pointerId, x: event.clientX, y: event.clientY, drag: null }
	// On the window: before a drag captures the pointer, it may be released outside the row.
	window.addEventListener(POINTER_UP, onPointerup, true)
}

/** Turns a mostly horizontal move into a drag, which starts from where the value is. */
function startDrag(from: Press, event: PointerEvent) {
	const dx = event.clientX - from.x
	if (Math.abs(dx) <= Math.max(DRAG_SLOP, Math.abs(event.clientY - from.y))) {
		return
	}
	from.drag = { x: from.x + Math.sign(dx) * DRAG_SLOP, position: position.value, value: props.value }
	if (event.currentTarget instanceof Element) {
		event.currentTarget.setPointerCapture(event.pointerId)
	}
	slider.value?.focus({ preventScroll: true })
	taps.reset()
	emit(GESTURE_START)
}

/** The pointer moved: a drag starts, or takes the value along. */
function onPointermove(event: PointerEvent) {
	if (press === null || event.pointerId !== press.id) {
		return
	}
	if (event.buttons === 0) {
		endPress()
		return
	}
	if (press.drag === null) {
		startDrag(press, event)
	}
	const { drag } = press
	const width = rail.value?.getBoundingClientRect().width ?? 0
	if (drag === null || width === 0) {
		return
	}
	const value = scale.value.toValue(drag.position + (event.clientX - drag.x) / width)
	if (value !== drag.value) {
		drag.value = value
		emit(CHANGE, value)
	}
}

/** Lifting the pointer ends a drag, or is a tap; the second quick tap of a finger resets. */
function onPointerup(event: PointerEvent) {
	if (press === null || event.pointerId !== press.id) {
		return
	}
	const tapped = press.drag === null
	endPress()
	if (tapped && event.pointerType !== MOUSE && taps.tap({ time: event.timeStamp, x: event.clientX, y: event.clientY })) {
		commit(props.neutral)
	}
}

/** The browser took the pointer, e.g. to scroll the sheet. */
function onPointerlost(event: PointerEvent) {
	if (event.pointerId === press?.id) {
		endPress()
	}
}

/** A double-click resets; the double tap of a finger is counted in `onPointerup`. */
function onDblclick() {
	if (!props.disabled && pointerType === MOUSE) {
		commit(props.neutral)
	}
}

/** The value a key names, `null` for a key the slider leaves alone. */
function keyValue(event: KeyboardEvent): number | null {
	if (event.ctrlKey || event.metaKey || event.altKey) {
		return null
	}
	if (event.key === HOME) {
		return props.spec.min
	}
	if (event.key === END) {
		return props.spec.max
	}
	const direction = ARROWS[event.key]
	return direction === undefined ? null : stepped(direction * (event.shiftKey ? LARGE_STEP : 1))
}

/** Moves the value by a key; each press is one gesture. */
function onKeydown(event: KeyboardEvent) {
	const value = keyValue(event)
	if (value === null) {
		return
	}
	event.preventDefault()
	if (!props.disabled && value !== props.value) {
		commit(value)
	}
}

/** The range moved by itself: by a screen reader's gesture, or by Page Up. */
function onInput(event: Event) {
	const control = event.target
	if (!(control instanceof HTMLInputElement)) {
		return
	}
	const moved = Number(control.value)
	const direction = Math.sign(moved - nativeValue.value)
	control.value = String(nativeValue.value)
	if (props.disabled || direction === 0) {
		return
	}
	const value = scale.value.toValue(moved / scale.value.steps)
	// Where the track is stretched, one native step is less than one step of the value.
	commit(value === props.value ? stepped(direction) : value)
}

watch(() => props.disabled, (disabled) => {
	if (disabled) {
		endPress()
	}
})
onBeforeUnmount(endPress)
</script>

<template>
	<label
		class="edit-slider"
		:class="{ 'edit-slider--sub': props.spec.parent !== undefined, 'edit-slider--disabled': props.disabled }"
		:data-param="props.spec.id"
		v-bind="tooltip"
		@pointerdown="onPointerdown"
		@pointermove="onPointermove"
		@pointercancel="onPointerlost"
		@lostpointercapture.self="onPointerlost"
		@dblclick="onDblclick">
		<span class="edit-slider__label">{{ label }}</span>
		<span
			class="edit-slider__value"
			:class="{ 'edit-slider__value--set': props.value !== props.neutral }"
			:style="{ minWidth: `${valueWidth(props.spec)}ch` }"
			aria-hidden="true">{{ text }}</span>
		<span class="edit-slider__track">
			<span ref="rail" class="edit-slider__rail">
				<span class="edit-slider__fill" :style="fill" />
			</span>
			<input
				ref="sliderInput"
				class="edit-slider__input"
				type="range"
				min="0"
				:max="scale.steps"
				step="1"
				:value="nativeValue"
				:aria-label="label"
				:aria-valuetext="text"
				:aria-disabled="props.disabled ? 'true' : undefined"
				@input="onInput"
				@keydown="onKeydown">
		</span>
	</label>
</template>

<style scoped>
/* One row of 44 px, a target as a whole; a vertical move scrolls the sheet. */
.edit-slider {
	--edit-slider-thumb: calc(var(--default-grid-baseline) * 5);
	--edit-slider-line: var(--default-grid-baseline);

	display: grid;
	grid-template-rows: auto minmax(0, 1fr);
	grid-template-columns: minmax(0, 1fr) auto;
	box-sizing: border-box;
	height: calc(var(--default-grid-baseline) * 11);
	cursor: pointer;
	font-size: var(--font-size-small);
	line-height: 1.4;
	touch-action: pan-y;
	user-select: none;
	-webkit-touch-callout: none;
}

.edit-slider--sub {
	padding-inline-start: calc(var(--default-grid-baseline) * 4);
}

.edit-slider--disabled {
	cursor: default;
}

.edit-slider__label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.edit-slider__value {
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
	text-align: end;
	white-space: nowrap;
}

.edit-slider__value--set {
	color: var(--color-main-text);
}

.edit-slider__track {
	position: relative;
	grid-column: 1 / -1;
	direction: ltr;
}

.edit-slider--disabled .edit-slider__track {
	opacity: 0.5;
}

/* The way of the thumb's centre; the line in it reaches the ends of the row. */
.edit-slider__rail {
	position: absolute;
	inset: calc(50% - var(--edit-slider-line) / 2) calc(var(--edit-slider-thumb) / 2) auto;
	height: var(--edit-slider-line);
}

.edit-slider__rail::before {
	position: absolute;
	border-radius: var(--border-radius-small);
	background: var(--color-background-darker);
	content: '';
	inset: 0 calc(var(--edit-slider-thumb) / -2);
}

.edit-slider__fill {
	position: absolute;
	background: var(--color-main-text);
	inset-block: 0;
}

/* The row takes the pointer; the range brings the keys, the focus and the screen reader. */
.edit-slider .edit-slider__input {
	position: absolute;
	width: 100%;
	min-width: 0;
	height: 100%;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: 0;
	appearance: none;
	background: transparent;
	box-shadow: none;
	inset: 0;
	pointer-events: none;
}

.edit-slider .edit-slider__input:focus-visible {
	border-radius: var(--border-radius-small);
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.edit-slider__input::-webkit-slider-runnable-track {
	height: var(--edit-slider-thumb);
	background: transparent;
}

.edit-slider__input::-moz-range-track {
	background: transparent;
}

.edit-slider__input::-webkit-slider-thumb {
	box-sizing: border-box;
	width: var(--edit-slider-thumb);
	height: var(--edit-slider-thumb);
	border: 2px solid var(--color-main-text);
	border-radius: 50%;
	appearance: none;
	background: var(--color-main-background);
}

.edit-slider__input::-moz-range-thumb {
	box-sizing: border-box;
	width: var(--edit-slider-thumb);
	height: var(--edit-slider-thumb);
	border: 2px solid var(--color-main-text);
	border-radius: 50%;
	background: var(--color-main-background);
}
</style>
