<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CropGrab, CropHandle } from '../logic/edit/crop-keys.ts'
import type { Crop } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { CropView, StageBox } from './crop-layout.ts'

import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { CROP_HANDLES, handleMove } from '../logic/edit/crop-keys.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { draggedCrop, MOVE } from './crop-drag.ts'
import { frameBox, grabBox, handleBox } from './crop-layout.ts'
import { CHANGE, GESTURE_END, GESTURE_START } from './edit-rows.ts'
import { handleText } from './edit-text.ts'

const props = defineProps<{
	/** The frame, the whole photo where there is no crop. */
	crop: Crop
	/** The size of the photo as shown. */
	size: Size
	/** The shape the frame keeps, null for a free one. */
	aspect: number | null
	/** Where the photo stands on the stage. */
	view: CropView
	/** Whether a gesture of the crop tool runs, which shows the thirds. */
	dragging: boolean
	/** Why nothing can change now, null while it can. */
	waitText: string | null
}>()

const emit = defineEmits<{
	change: [crop: Crop]
	gestureStart: []
	gestureEnd: []
}>()

/** How far a pointer may move, in CSS pixels, before it drags. */
const DRAG_SLOP = 4
const GRAB = '[data-grab]'

/** The one pointer that may drag, and the drag it became. */
interface Press {
	readonly id: number
	readonly grab: CropGrab
	readonly x: number
	readonly y: number
	drag: { readonly from: Crop, readonly x: number, readonly y: number } | null
}

const overlay = useTemplateRef<HTMLElement>('cropOverlay')
/** The pointers that are down; two of them pinch the photo and drag nothing. */
const pointers = new Set<number>()
let press: Press | null = null

const frame = computed(() => frameBox(props.crop, props.size, props.view))
const area = computed(() => grabBox(frame.value, props.view.stage))
const handles = computed(() => CROP_HANDLES.map((handle) => ({ handle, label: handleText(handle), style: styleOf(handleBox(handle, area.value)) })))
/** The stage without the frame, which is dimmed. */
const shade = computed(() => {
	const { left, top, width, height } = frame.value
	const [right, bottom] = [left + width, top + height]
	return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`
})

/** A box as inline styles. */
function styleOf({ left, top, width, height }: StageBox) {
	return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }
}

/** What lies under the pointer: a handle or the inside of the frame. */
function grabAt(target: EventTarget | null): CropGrab | null {
	const grab = target instanceof Element ? target.closest<HTMLElement>(GRAB)?.dataset.grab : undefined
	return grab === MOVE ? MOVE : CROP_HANDLES.find((handle) => handle === grab) ?? null
}

/** Lets go of the frame and ends the drag, if there was one. */
function release() {
	const dragged = press !== null && press.drag !== null
	press = null
	if (dragged) {
		emit(GESTURE_END)
	}
}

/** A first finger takes hold of the frame; a second one leaves it to the pinch. */
function onPointerdown(event: PointerEvent) {
	if (event.isPrimary) {
		pointers.clear()
	}
	pointers.add(event.pointerId)
	overlay.value?.setPointerCapture?.(event.pointerId)
	release()
	const grab = grabAt(event.target)
	if (grab !== null && pointers.size === 1 && event.button === 0 && props.waitText === null) {
		press = { id: event.pointerId, grab, x: event.clientX, y: event.clientY, drag: null }
	}
}

/** The held handle or frame follows its pointer, measured from the frame it began with. */
function onPointermove(event: PointerEvent) {
	if (press === null || event.pointerId !== press.id) {
		return
	}
	if (press.drag === null) {
		const [wayX, wayY] = [event.clientX - press.x, event.clientY - press.y]
		const way = Math.hypot(wayX, wayY)
		if (way < DRAG_SLOP) {
			return
		}
		// Only the slop itself is left out, so a fast first move does not leave the handle behind.
		press.drag = { from: props.crop, x: press.x + wayX * DRAG_SLOP / way, y: press.y + wayY * DRAG_SLOP / way }
		emit(GESTURE_START)
	}
	const { from, x, y } = press.drag
	emit(CHANGE, draggedCrop(from, press.grab, { x: (event.clientX - x) / props.view.scale, y: (event.clientY - y) / props.view.scale }, props.aspect, props.size))
}

/** A pointer was lifted, or the browser took it. */
function onPointerend(event: PointerEvent) {
	pointers.delete(event.pointerId)
	if (event.pointerId === press?.id) {
		release()
	}
}

/** Moves a focused handle by an arrow key; each press is one gesture. */
function onKeydown(event: KeyboardEvent, handle: CropHandle) {
	if (event.ctrlKey || event.metaKey || event.altKey) {
		return
	}
	const by = handleMove(event, handle, props.aspect, props.size)
	if (by === null) {
		return
	}
	event.preventDefault()
	if (props.waitText === null) {
		emit(GESTURE_START)
		emit(CHANGE, draggedCrop(props.crop, handle, by, props.aspect, props.size))
		emit(GESTURE_END)
	}
}

watch(() => props.waitText, (waitText) => {
	if (waitText !== null) {
		release()
	}
})
onBeforeUnmount(release)
</script>

<template>
	<div
		ref="cropOverlay"
		class="crop-overlay"
		role="group"
		:aria-label="t('honeycomb', 'Crop frame')"
		@pointerdown="onPointerdown"
		@pointermove="onPointermove"
		@pointerup="onPointerend"
		@pointercancel="onPointerend"
		@lostpointercapture="onPointerend">
		<div class="crop-overlay__shade" :style="{ clipPath: shade }" />
		<div class="crop-overlay__frame" :style="styleOf(frame)">
			<template v-if="props.dragging">
				<span
					v-for="line in ['left', 'right', 'top', 'bottom']"
					:key="line"
					class="crop-overlay__third"
					:class="`crop-overlay__third--${line}`" />
			</template>
			<span
				v-for="handle in CROP_HANDLES"
				:key="handle"
				class="crop-overlay__mark"
				:class="`crop-overlay__mark--${handle}`" />
		</div>
		<div class="crop-overlay__inside" :data-grab="MOVE" :style="styleOf(area)" />
		<div
			v-for="{ handle, label, style } in handles"
			:key="handle"
			class="crop-overlay__handle"
			:class="`crop-overlay__handle--${handle}`"
			role="button"
			tabindex="0"
			:data-grab="handle"
			:aria-label="label"
			:aria-disabled="props.waitText === null ? undefined : 'true'"
			:style="style"
			v-bind="tip(props.waitText ?? label, undefined, true)"
			@keydown="onKeydown($event, handle)" />
	</div>
</template>

<style scoped>
.crop-overlay {
	--crop-mark: calc(var(--default-grid-baseline) * 5);
	--crop-bar: calc(var(--default-grid-baseline) * 6);

	position: absolute;
	overflow: hidden;
	inset: 0;
	touch-action: none;
}

.crop-overlay__shade,
.crop-overlay__frame {
	pointer-events: none;
}

/* The stage's own colour over the photo, which leaves 40 % of it. */
.crop-overlay__shade {
	position: absolute;
	background: color-mix(in srgb, var(--color-main-background) 60%, transparent);
	inset: 0;
}

.crop-overlay__frame,
.crop-overlay__inside,
.crop-overlay__handle {
	position: absolute;
	box-sizing: border-box;
}

.crop-overlay__frame {
	border: 1px solid var(--color-main-text);
}

.crop-overlay__inside {
	cursor: move;
}

.crop-overlay__handle:focus-visible {
	border-radius: var(--border-radius-small);
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.crop-overlay__handle--nw,
.crop-overlay__handle--se {
	cursor: nwse-resize;
}

.crop-overlay__handle--ne,
.crop-overlay__handle--sw {
	cursor: nesw-resize;
}

.crop-overlay__handle--n,
.crop-overlay__handle--s {
	cursor: ns-resize;
}

.crop-overlay__handle--e,
.crop-overlay__handle--w {
	cursor: ew-resize;
}

.crop-overlay__third {
	position: absolute;
	background: color-mix(in srgb, var(--color-main-text) 45%, transparent);
}

.crop-overlay__third--left,
.crop-overlay__third--right {
	width: 1px;
	inset-block: 0;
}

.crop-overlay__third--top,
.crop-overlay__third--bottom {
	height: 1px;
	inset-inline: 0;
}

.crop-overlay__third--left {
	left: 33.333%;
}

.crop-overlay__third--right {
	left: 66.667%;
}

.crop-overlay__third--top {
	top: 33.333%;
}

.crop-overlay__third--bottom {
	top: 66.667%;
}

/* The bars lie on the frame's line, half of them outside; a tiny frame gets short ones. */
.crop-overlay__mark {
	--crop-out: calc(var(--default-grid-baseline) / -2 - 1px);

	position: absolute;
	box-sizing: border-box;
	width: var(--crop-mark);
	max-width: 50%;
	height: var(--crop-mark);
	max-height: 50%;
	border: 0 solid var(--color-main-text);
}

.crop-overlay__mark--nw,
.crop-overlay__mark--n,
.crop-overlay__mark--ne {
	top: var(--crop-out);
	border-top-width: var(--default-grid-baseline);
}

.crop-overlay__mark--sw,
.crop-overlay__mark--s,
.crop-overlay__mark--se {
	bottom: var(--crop-out);
	border-bottom-width: var(--default-grid-baseline);
}

.crop-overlay__mark--nw,
.crop-overlay__mark--w,
.crop-overlay__mark--sw {
	left: var(--crop-out);
	border-left-width: var(--default-grid-baseline);
}

.crop-overlay__mark--ne,
.crop-overlay__mark--e,
.crop-overlay__mark--se {
	right: var(--crop-out);
	border-right-width: var(--default-grid-baseline);
}

.crop-overlay__mark--n,
.crop-overlay__mark--s {
	left: 50%;
	width: var(--crop-bar);
	height: var(--default-grid-baseline);
	transform: translateX(-50%);
}

.crop-overlay__mark--w,
.crop-overlay__mark--e {
	top: 50%;
	width: var(--default-grid-baseline);
	height: var(--crop-bar);
	transform: translateY(-50%);
}
</style>
