<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Geometries, PairState, Side } from '../logic/compare-pair.ts'
import type { ShareRect } from '../logic/compare-view.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Point, Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PaneAction } from '../logic/pane-gesture.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { PreviewAnalysis } from '../series/compare-analysis.ts'
import type { PeakingResult } from '../series/compare-peaking.ts'
import type { ObserveSize } from '../shared/observe-size.ts'

import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import EditedPicture from '../edit/EditedPicture.vue'
import CompareClipping from './CompareClipping.vue'
import CompareHistogram from './CompareHistogram.vue'
import CompareNavigator from './CompareNavigator.vue'
import ComparePeaking from './ComparePeaking.vue'
import { cropMap } from '../logic/compare-crop.ts'
import { activeSide } from '../logic/compare-pair.ts'
import { fitScale, imageBox, visibleRect, zoomLevel } from '../logic/compare-view.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { paneGesture } from '../logic/pane-gesture.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** How a side with an edit shows: the edit, or null while it is read, and the part of the photo its crop keeps. */
interface EditedSide {
	readonly edit: EditWrite | null
	readonly frame: Size | null
}

const props = defineProps<{
	/** The sides it draws, bottom first: one, or B under A in wipe. */
	layers: readonly Side[]
	pair: PairState
	geometries: Geometries
	/** Both photos, and how each with an edit shows; its large picture is then the edited one. */
	pictures: readonly [Picture<ListingEntry>, Picture<ListingEntry>]
	edits: readonly [EditedSide | null, EditedSide | null]
	/** The large preview and the full image of each side. */
	sources: readonly [{ preview: string, full: string }, { preview: string, full: string }]
	analyses: readonly [PreviewAnalysis | null, PreviewAnalysis | null]
	histogram: boolean
	clipping: boolean
	/** The peaking answers of both sides, null while peaking is off. */
	peaking: readonly [PeakingResult | null, PeakingResult | null] | null
	active: boolean
	/** The pane's accessible name: the photo, its side and its zoom. */
	label: string
	/** The zoom shown on the photo: "Fit · 23 %". */
	zoomText: string
	observeSize: ObserveSize
}>()

const emit = defineEmits<{
	size: [size: Size]
	gesture: [action: PaneAction]
	wheel: [point: Point, deltaY: number, deltaMode: number, pinch: boolean]
	activate: [side: Side]
	navigate: [side: Side, dx: number, dy: number]
	wipe: [to: number]
	preview: [side: Side, size: Size]
	/** This browser could not draw a side's edit. */
	undrawn: [edit: EditWrite]
}>()

/** A side without an edit. */
function thumbOf(side: Side) {
	const edited = props.edits[side]
	return edited === null ? null : { picture: props.pictures[side], edit: edited.edit }
}

/** The full image loads once the zoom passes this multiple of fit (SERIES-010.3). */
const SHARP_FROM_FIT = 1.5

/** How far an arrow key moves the wipe, and with Shift. */
const WIPE_STEP = 0.02
const WIPE_STEP_FAR = 0.1

const LETTERS = ['A', 'B'] as const

const element = useTemplateRef<HTMLElement>('element')
const handle = useTemplateRef<HTMLElement>('handle')
const gestures = paneGesture()
let stopObserving = () => {}
onMounted(() => {
	stopObserving = props.observeSize(element.value!, (width, height) => emit('size', { width, height }))
})
onBeforeUnmount(() => stopObserving())

const wiping = computed(() => props.pair.mode === 'wipe')

/** Each drawn side: its box, whether it needs the full image and draws pixels unsmoothed, and its clip in wipe. */
const drawn = computed(() => props.layers.map((side) => {
	const view = props.pair.views[side]
	const geometry = props.geometries[side]
	const box = imageBox(view, geometry)
	const clip = wiping.value && side === 0 ? `inset(0 ${(1 - props.pair.wipe) * 100}% 0 0)` : 'none'
	return {
		side,
		box: { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` },
		sharp: view.scale > fitScale(geometry) * SHARP_FROM_FIT,
		pixelated: zoomLevel(view, geometry) >= 1,
		clip,
	}
}))

/** How each side's edited picture lies on its preview, null where it is the preview. */
const maps = computed(() => ([0, 1] as const).map((side) => {
	const edit = props.edits[side]?.edit
	return edit ? cropMap(edit, imageMember(props.pictures[side]).orientation) : null
}))

/** A rectangle of shares as a style. */
const placed = ({ x, y, width, height }: ShareRect) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` })

/** Where the whole photo's overlays lie over the edited picture; inline styles only where it differs from the preview. */
function overlayStyles(side: Side) {
	const overlay = maps.value[side]?.overlay
	if (overlay === undefined) {
		return {}
	}
	const { box, origin, angle, turned, turnCss } = overlay
	return {
		box: {
			...placed(box),
			transformOrigin: `${origin.x * 100}% ${origin.y * 100}%`,
			transform: angle === 0 ? undefined : `rotate(${-angle}deg)`,
		},
		turned: turnCss === '' ? undefined : { ...placed(turned), transform: turnCss },
	}
}

/** The side the navigator shows: the pane's photo, the active one in wipe. */
const navigated = computed((): Side => props.layers.length === 1 ? props.layers[0]! : activeSide(props.pair))
const navigator = computed(() => {
	const side = navigated.value
	const view = props.pair.views[side]
	return view.fit ? null : { side, visible: visibleRect(view, props.geometries[side]) }
})

/** A pointer's point in the pane. */
function pointOf(event: { clientX: number, clientY: number }): Point {
	const box = element.value!.getBoundingClientRect()
	return { x: event.clientX - box.left, y: event.clientY - box.top }
}

/** The side under a point: in wipe the side of the handle it is on. */
function sideAt(point: Point): Side {
	return wiping.value ? (point.x < props.pair.wipe * element.value!.clientWidth ? 0 : 1) : props.layers[0]!
}

/** A press activates the side under it and starts a gesture; a mouse only with its main button. */
function onDown(event: PointerEvent) {
	if (event.pointerType === 'mouse' && event.button !== 0) {
		return
	}
	const point = pointOf(event)
	emit('activate', sideAt(point))
	element.value!.setPointerCapture?.(event.pointerId)
	gestures.down(event.pointerId, point, event.pointerType === 'mouse' ? 'mouse' : 'touch')
}

/** Emits a gesture's action, if it has one. */
function act(action: PaneAction | null) {
	if (action !== null) {
		emit('gesture', action)
	}
}

/** The wheel zooms at the pointer; a trackpad pinch arrives with Ctrl. */
function onWheel(event: WheelEvent) {
	emit('wheel', pointOf(event), event.deltaY, event.deltaMode, event.ctrlKey)
}

/** The wipe handle follows a drag over the pane. */
function onWipeDrag(event: PointerEvent) {
	event.stopPropagation()
	if (event.type === 'pointerdown') {
		handle.value?.setPointerCapture?.(event.pointerId)
	} else if (handle.value?.hasPointerCapture?.(event.pointerId) ?? false) {
		emit('wipe', pointOf(event).x / element.value!.clientWidth)
	}
}

/** The arrows move the wipe handle by 2 %, with Shift by 10 %. */
function onWipeKey(event: KeyboardEvent) {
	const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
	if (direction !== undefined) {
		event.preventDefault()
		event.stopPropagation()
		emit('wipe', props.pair.wipe + direction * (event.shiftKey ? WIPE_STEP_FAR : WIPE_STEP))
	}
}
</script>

<template>
	<div
		ref="element"
		class="compare-two__pane"
		:class="{ 'compare-two__pane--active': props.active }"
		tabindex="0"
		role="group"
		:aria-label="props.label"
		@focus="emit('activate', props.layers.at(-1)!)"
		@pointerdown="onDown"
		@pointermove="act(gestures.move($event.pointerId, pointOf($event)))"
		@pointerup="act(gestures.up($event.pointerId, pointOf($event), $event.timeStamp))"
		@pointercancel="gestures.cancel($event.pointerId)"
		@wheel.prevent="onWheel">
		<div
			v-for="layer in drawn"
			:key="layer.side"
			class="compare-two__layer"
			:style="{ clipPath: layer.clip }">
			<div class="compare-two__photo" :class="{ 'compare-two__photo--pixelated': layer.pixelated, 'compare-two__photo--edited': props.edits[layer.side] !== null }" :style="layer.box">
				<EditedPicture
					v-if="props.edits[layer.side] !== null"
					class="compare-two__image"
					:picture="props.pictures[layer.side]"
					:edit="props.edits[layer.side]!.edit"
					:name="props.pictures[layer.side].baseName"
					current
					@undrawn="emit('undrawn', $event)" />
				<template v-else>
					<img
						class="compare-two__image"
						:src="props.sources[layer.side].preview"
						alt=""
						draggable="false"
						@load="emit('preview', layer.side, { width: ($event.target as HTMLImageElement).naturalWidth, height: ($event.target as HTMLImageElement).naturalHeight })">
					<img
						v-if="layer.sharp"
						class="compare-two__image"
						:src="props.sources[layer.side].full"
						alt=""
						draggable="false">
				</template>
				<div class="compare-two__overlays" :style="overlayStyles(layer.side).box">
					<div class="compare-two__turned" :style="overlayStyles(layer.side).turned">
						<CompareClipping v-if="props.clipping" :clipping="props.analyses[layer.side]?.clipping ?? null" />
						<ComparePeaking v-if="props.peaking !== null" :result="props.peaking[layer.side]" />
					</div>
				</div>
			</div>
		</div>
		<span v-if="props.pair.mode === 'blink'" class="compare-two__big-tag" aria-hidden="true">{{ LETTERS[props.layers[0]!] }}</span>
		<template v-if="wiping">
			<span class="compare-two__tag compare-two__tag--left" aria-hidden="true">{{ LETTERS[0] }}</span>
			<span class="compare-two__tag compare-two__tag--right" aria-hidden="true">{{ LETTERS[1] }}</span>
			<div
				ref="handle"
				class="compare-two__wipe"
				role="slider"
				tabindex="0"
				:aria-label="t('honeycomb', 'Wipe position')"
				aria-valuemin="0"
				aria-valuemax="100"
				:aria-valuenow="Math.round(props.pair.wipe * 100)"
				:style="{ left: `${props.pair.wipe * 100}%` }"
				v-bind="tip(t('honeycomb', 'Wipe position'), undefined, true)"
				@pointerdown="onWipeDrag"
				@pointermove="onWipeDrag"
				@keydown="onWipeKey" />
		</template>
		<div v-if="props.histogram" class="compare-two__histograms">
			<template v-for="side in [...props.layers].sort()" :key="side">
				<CompareHistogram v-if="props.analyses[side] !== null" :histogram="props.analyses[side]!.histogram" />
			</template>
		</div>
		<span class="compare-two__zoom">{{ props.zoomText }}</span>
		<CompareNavigator
			v-if="navigator !== null"
			:src="props.sources[navigator.side].preview"
			:thumb="thumbOf(navigator.side)"
			:image="props.geometries[navigator.side].image"
			:visible="navigator.visible"
			@move="(dx, dy) => emit('navigate', navigator!.side, dx, dy)" />
	</div>
</template>

<style scoped>
.compare-two__pane {
	position: relative;
	overflow: hidden;
	min-width: 0;
	min-height: 0;
	border: 2px solid transparent;
	border-radius: var(--border-radius-element);
	background: var(--honeycomb-stage);
	touch-action: none;
	cursor: zoom-in;
}

.compare-two__pane--active {
	border-color: var(--color-primary-element);
}

.compare-two__layer {
	position: absolute;
	inset: 0;
}

.compare-two__photo {
	position: absolute;
}

.compare-two__photo--edited {
	overflow: hidden;
}

.compare-two__overlays,
.compare-two__turned {
	position: absolute;
	inset: 0;
	pointer-events: none;
}

.compare-two__image {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	user-select: none;
}

.compare-two__photo--pixelated .compare-two__image {
	image-rendering: pixelated;
}

.compare-two__big-tag,
.compare-two__tag {
	position: absolute;
	top: 8px;
	padding: 0 8px;
	border-radius: var(--border-radius-element);
	background: color-mix(in srgb, var(--color-main-background) 80%, transparent);
	color: var(--color-main-text);
	font-weight: bold;
	pointer-events: none;
}

.compare-two__big-tag {
	left: 8px;
	font-size: 48px;
	line-height: 1.2;
}

.compare-two__tag--left {
	left: 8px;
}

.compare-two__tag--right {
	right: 8px;
}

.compare-two__wipe {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 44px;
	margin-left: -22px;
	cursor: ew-resize;
	touch-action: none;
}

.compare-two__wipe::before {
	content: '';
	position: absolute;
	top: 0;
	bottom: 0;
	left: 21px;
	width: 2px;
	background: var(--color-primary-element);
}

.compare-two__histograms {
	position: absolute;
	top: 8px;
	right: 8px;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.compare-two__zoom {
	position: absolute;
	bottom: 8px;
	left: 8px;
	padding: 2px 8px;
	border-radius: var(--border-radius-element);
	background: var(--honeycomb-photo-shade);
	color: var(--honeycomb-stage-text);
	font-size: 13px;
	font-variant-numeric: tabular-nums;
	pointer-events: none;
	white-space: nowrap;
}
</style>
