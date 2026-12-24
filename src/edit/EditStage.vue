<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Crop, EditSettings } from '../logic/edit/schema.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { GestureAction, GesturePointer } from '../logic/loupe-gesture.ts'
import type { PinchCentre, Size, Zoom } from '../logic/loupe-zoom.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { CropView } from './crop-layout.ts'
import type { EditSource } from './edit-source.ts'
import type { Renderer } from './renderer.ts'

import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import CropOverlay from './CropOverlay.vue'
import SplitHandle from './SplitHandle.vue'
import { beforeOf, splitAt } from '../logic/edit/compare.ts'
import { viewTransform } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { longPress } from '../logic/long-press.ts'
import { loupeGestures } from '../logic/loupe-gesture.ts'
import { FIT, fitSize, fullScale, isZoomed, panBy, pinchZoom, toggleZoom } from '../logic/loupe-zoom.ts'
import { displayTurn, normalOrientation } from '../logic/orientation.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { CROP_ROOM } from './crop-layout.ts'
import { pixelsOf } from './edit-painter.ts'
import { createRenderer, factsOf } from './renderer.ts'
import { WINDOW_BLUR } from './use-compare.ts'
import { CONTEXT_LOST, CONTEXT_RESTORED, EditingUnavailableError, TextureTooLargeError } from './webgl-support.ts'

const props = withDefaults(defineProps<{
	/** The photo's name, which the canvas is called. */
	name: string
	/** The pixels to draw, null while they load. */
	source: EditSource | null
	settings: EditSettings
	/** Whether a slider or the crop frame is dragged, while which a coarser picture keeps up with the finger. */
	dragging: boolean
	/** Whether *Before* is held, which shows the whole photo unedited. */
	before?: boolean
	/** The share of the photo at fit left of the divider, null without the split view. */
	split?: number | null
	/** The orientation the photo is shown in, on which the crop lies. */
	orientation?: number
	/** The orientation the pixels lie in. */
	loadedOrientation?: number
	/** Whether the crop tool is open, which shows the whole photo with the frame on it. */
	cropping?: boolean
	/** The shape the crop frame keeps, null for a free one. */
	aspect?: number | null
	/** Why nothing can change now, null while it can. */
	waitText?: string | null
	schedule?: Schedule
	observeSize?: ObserveSize
	devicePixelRatio?: () => number
}>(), { before: false, split: null, orientation: normalOrientation, loadedOrientation: normalOrientation, cropping: false, aspect: null, waitText: null, schedule: browserSchedule, observeSize: observeElementSize, devicePixelRatio: () => window.devicePixelRatio })

const emit = defineEmits<{
	/** Whether the browser can draw: it may take the context away and give it back. */
	available: [available: boolean]
	/** A long press on the photo starts or ends *Before*. */
	holdPhoto: [down: boolean]
	/** The divider was moved. */
	split: [position: number]
	/** The crop frame was dragged. */
	crop: [crop: Crop]
	gestureStart: []
	gestureEnd: []
}>()

defineSlots<{
	/** What shows until the first picture is drawn, in the room it has. */
	default?: (slot: { size: Size }) => unknown
}>()

type ActionKind = GestureAction['kind']
type ActionOf<K extends ActionKind> = Extract<GestureAction, { kind: K }>
/** What the stage does for the gestures it knows. */
type Reactions = { readonly [K in ActionKind]?: (action: ActionOf<K>) => void }

const MOUSE = 'mouse'
const PEN = 'pen'
const TOUCH = 'touch'
/** How long a finger rests on the photo before *Before* shows. */
const HOLD_MS = 500

const stage = useTemplateRef<HTMLElement>('editStage')
const canvas = useTemplateRef<HTMLCanvasElement>('editCanvas')
const size = ref<Size>({ width: 0, height: 0 })
const zoom = ref<Zoom>(FIT)
const isPinching = ref(false)
/** Whether a picture is asked for and not drawn yet. */
const isDue = ref(false)
/** Whether the canvas shows the photo. */
const isDrawn = ref(false)
let renderer: Renderer | null = null
let frame = 0
let stopObserving = () => {}
const events = new AbortController()

/** The user's turn since the pixels were loaded, which the canvas shows by CSS. */
const turn = computed(() => displayTurn(props.orientation, props.loadedOrientation))
/** The size of the photo as shown. */
const photo = computed<Size | null>(() => (props.source === null ? null : turnedSize(props.source)))
const crop = computed(() => (photo.value === null ? null : frameOf(props.settings.crop, photo.value)))
/** What shows of the photo: the crop, or in the crop tool all of it. */
const shown = computed<Size | null>(() => (photo.value === null || crop.value === null ? null : viewTransform(crop.value, photo.value, props.cropping).size))
/** The room the photo is fitted into, in the crop tool with space for the handles around it. */
const room = computed<Size>(() => {
	const margin = props.cropping ? 2 * CROP_ROOM : 0
	return { width: Math.max(0, size.value.width - margin), height: Math.max(0, size.value.height - margin) }
})
const fitted = computed<Size>(() => (shown.value === null ? { width: 0, height: 0 } : fitSize(shown.value.width / shown.value.height, room.value)))
const maxScale = computed(() => (shown.value === null ? 1 : fullScale(Math.max(shown.value.width, shown.value.height), fitted.value, props.devicePixelRatio())))
/** The settings with the crop on the pixels as they were loaded. */
const drawnSettings = computed<EditSettings>(() => ({ ...props.settings, crop: reorientedCrop(props.settings.crop, props.orientation, props.loadedOrientation) }))
/** The canvas before its turn, in CSS pixels. */
const laidOut = computed<Size>(() => turnedSize(fitted.value))
const transform = computed(() => `translate(${zoom.value.x}px, ${zoom.value.y}px) scale(${zoom.value.scale}) ${turn.value.css}`.trimEnd())
/** The canvas in device pixels: one per CSS pixel during a gesture, else the screen's own, never more than the photo has. */
const drawn = computed<Size | null>(() => {
	if (props.source === null || shown.value === null || fitted.value.width === 0) {
		return null
	}
	const pixels = pixelsOf(props.source, turnedSize(shown.value))
	const wanted = laidOut.value.width * zoom.value.scale * (props.dragging || isPinching.value ? 1 : props.devicePixelRatio())
	const share = Math.min(1, wanted / pixels.width)
	return { width: Math.max(1, Math.round(pixels.width * share)), height: Math.max(1, Math.round(pixels.height * share)) }
})
/** Where the crop frame finds the photo; null while there is none. */
const cropView = computed<CropView | null>(() => (!props.cropping || shown.value === null || fitted.value.width === 0
	? null
	: { stage: size.value, centre: zoom.value, scale: fitted.value.width * zoom.value.scale / shown.value.width }))

/** A size of the loaded pixels as shown, or the other way round. */
function turnedSize(of: Size): Size {
	return turn.value.swapsAxes ? { width: of.height, height: of.width } : { width: of.width, height: of.height }
}

/** The photo as the canvas shows it on the stage, in CSS pixels. */
const placed = computed(() => {
	const width = fitted.value.width * zoom.value.scale
	const height = fitted.value.height * zoom.value.scale
	return { left: (size.value.width - width) / 2 + zoom.value.x, top: (size.value.height - height) / 2 + zoom.value.y, width, height }
})
/** Where the divider stands, which stays with the screen while the photo zooms and pans; null without one. */
const divider = computed(() => {
	if (props.split === null || drawn.value === null) {
		return null
	}
	const x = (size.value.width - fitted.value.width) / 2 + props.split * fitted.value.width
	const { left, top, width, height } = placed.value
	const box = { left: Math.max(0, left), right: Math.min(size.value.width, left + width), top: Math.max(0, top), bottom: Math.min(size.value.height, top + height) }
	return { x, box, position: props.split }
})
/** The canvas column the divider is on; none while *Before* shows the whole photo. */
const splitColumn = computed(() => (props.before || divider.value === null || drawn.value === null
	? null
	: splitAt((divider.value.x - placed.value.left) / placed.value.width, drawn.value.width)))

/** Draws with the browser's next frame, once however often it is asked. */
function scheduleDraw() {
	if (!isDue.value) {
		isDue.value = true
		frame = requestAnimationFrame(draw)
	}
}

/** Draws the photo with the settings as they are now. */
function draw() {
	isDue.value = false
	const { source } = props
	const settings = props.before && source !== null ? beforeOf(drawnSettings.value, factsOf(source)) : drawnSettings.value
	if (renderer !== null && source !== null && drawn.value !== null) {
		attempt(() => {
			const view = { ...viewTransform(frameOf(settings.crop, source), source, props.cropping), canvas: drawn.value! }
			renderer?.draw(settings, view, { split: splitColumn.value })
			isDrawn.value = true
		})
	}
}

/** Runs a step of the renderer; tells when the browser cannot draw. */
function attempt(run: () => void) {
	try {
		run()
	} catch (error) {
		if (!(error instanceof EditingUnavailableError)) {
			throw error
		}
		emit('available', false)
	}
}

/** Hands the pixels to the renderer; a preview too large for the device leaves the smaller one. */
function load(source: EditSource, before: EditSource | null) {
	try {
		renderer?.setSource(source)
	} catch (error) {
		if (!(error instanceof TextureTooLargeError) || before === null) {
			throw error
		}
	}
}

watch(() => props.source, (source, before) => {
	if (source === null) {
		zoom.value = FIT
		isDrawn.value = false
		return
	}
	attempt(() => load(source, before))
	scheduleDraw()
})
watch([() => props.settings, () => props.before, drawn, splitColumn, () => props.cropping, () => props.orientation], scheduleDraw)
watch(() => props.cropping, () => {
	zoom.value = FIT
})

const gestures = loupeGestures(() => ({ ...size.value, zoomed: isZoomed(zoom.value) }))
let panFrom: Zoom = FIT
let pinchFrom: { zoom: Zoom, centre: PinchCentre } = { zoom: FIT, centre: { x: 0, y: 0, distance: 0 } }

/** A centre relative to the stage's middle, as zooming counts it. */
function centred(centre: PinchCentre): PinchCentre {
	return { ...centre, x: centre.x - size.value.width / 2, y: centre.y - size.value.height / 2 }
}

const press = longPress((run, ms) => props.schedule(run, ms), HOLD_MS)
/** The fingers on the photo, and whether the press holds *Before*. */
const fingers = new Set<number>()
let isHolding = false

/** Ends the press; lets *Before* go if it holds it. */
function endPress() {
	press.stop()
	if (isHolding) {
		isHolding = false
		emit('holdPhoto', false)
	}
}

/** Pans and pinches as in the loupe; its other gestures page or decide, which Edit does not. In the crop tool one finger belongs to the frame. */
const reactions: Reactions = {
	'pan-start': () => {
		panFrom = zoom.value
	},
	pan: ({ dx, dy }) => {
		if (!isHolding && !props.cropping) {
			zoom.value = panBy(panFrom, dx, dy, fitted.value, room.value)
		}
	},
	'pinch-start': ({ centre }) => {
		isPinching.value = true
		pinchFrom = { zoom: zoom.value, centre: centred(centre) }
	},
	pinch: ({ centre }) => {
		zoom.value = pinchZoom(pinchFrom.zoom, pinchFrom.centre, centred(centre), maxScale.value, fitted.value, room.value)
	},
	'pinch-end': () => {
		isPinching.value = false
		zoom.value = isZoomed(zoom.value) ? zoom.value : FIT
	},
}

/** Carries out what a gesture asks for. */
function act<K extends ActionKind>(action: (ActionOf<K> & { readonly kind: K }) | null) {
	if (action !== null) {
		reactions[action.kind]?.(action)
	}
}

/** The pointer as the gestures take it, relative to the area the photo is fitted into. */
function pointerOf(event: PointerEvent): GesturePointer {
	const rect = stage.value!.getBoundingClientRect()
	const type = event.pointerType === MOUSE || event.pointerType === PEN ? event.pointerType : TOUCH
	return { id: event.pointerId, x: event.clientX - rect.left - (rect.width - size.value.width) / 2, y: event.clientY - rect.top - (rect.height - size.value.height) / 2, time: event.timeStamp, type }
}

/** Starts a gesture and keeps its pointer when it leaves the stage; one finger alone may hold *Before*. */
function onPointerDown(event: PointerEvent) {
	if (event.target instanceof Element && event.target.closest('[data-over-photo]') !== null) {
		return
	}
	// The crop frame captures its pointers itself; they reach the stage from there.
	if (!props.cropping) {
		stage.value!.setPointerCapture?.(event.pointerId)
	}
	fingers.add(event.pointerId)
	if (fingers.size > 1) {
		endPress()
	} else if (event.pointerType !== MOUSE || event.button === 0) {
		press.down(event.clientX, event.clientY, () => {
			isHolding = true
			emit('holdPhoto', true)
		})
	}
	act(gestures.down(pointerOf(event)))
}

/** Follows a pointer; one that moves too far is a drag. */
function onPointerMove(event: PointerEvent) {
	if (fingers.has(event.pointerId) && !isHolding) {
		press.move(event.clientX, event.clientY)
	}
	act(gestures.move(pointerOf(event)))
}

/** A lifted or cancelled pointer ends the press. */
function onPointerEnd(event: PointerEvent, run: 'up' | 'cancel') {
	if (fingers.delete(event.pointerId)) {
		endPress()
	}
	act(gestures[run](pointerOf(event)))
}

onMounted(() => {
	stopObserving = props.observeSize(stage.value!, (width, height) => {
		size.value = { width, height }
	})
	window.addEventListener(WINDOW_BLUR, () => {
		fingers.clear()
		endPress()
	}, { signal: events.signal })
	const target = canvas.value!
	attempt(() => {
		renderer = createRenderer(target)
	})
	target.addEventListener(CONTEXT_LOST, () => emit('available', false), { signal: events.signal })
	target.addEventListener(CONTEXT_RESTORED, () => {
		emit('available', true)
		scheduleDraw()
	}, { signal: events.signal })
	if (props.source !== null) {
		const { source } = props
		attempt(() => load(source, null))
		scheduleDraw()
	}
})
onBeforeUnmount(() => {
	press.stop()
	stopObserving()
	cancelAnimationFrame(frame)
	events.abort()
	renderer?.dispose()
	renderer = null
})

defineExpose({
	/** Whether no picture waits to be drawn. */
	settled: computed(() => !isDue.value),
	/** Switches between fit and 100 %. */
	toggleZoom: () => void (zoom.value = toggleZoom(zoom.value, { x: 0, y: 0 }, maxScale.value, fitted.value, room.value)),
})
</script>

<template>
	<div
		ref="editStage"
		class="edit-stage"
		data-tip-avoid
		@pointerdown="onPointerDown"
		@pointermove="onPointerMove"
		@pointerup="onPointerEnd($event, 'up')"
		@pointercancel="onPointerEnd($event, 'cancel')"
		@contextmenu.prevent>
		<div v-if="!isDrawn" class="edit-stage__preview">
			<slot :size="size" />
		</div>
		<canvas
			ref="editCanvas"
			class="edit-stage__photo"
			:class="{ 'edit-stage__photo--waiting': !isDrawn }"
			role="img"
			:aria-label="props.name"
			:style="{ width: `${laidOut.width}px`, height: `${laidOut.height}px`, transform }" />
		<SplitHandle
			v-if="divider !== null && isDrawn"
			:position="divider.position"
			:x="divider.x"
			:box="divider.box"
			:width="fitted.width"
			:away="props.before"
			@slide="emit('split', $event)" />
		<CropOverlay
			v-if="cropView !== null && crop !== null && photo !== null"
			:crop="crop"
			:size="photo"
			:aspect="props.aspect"
			:view="cropView"
			:dragging="props.dragging"
			:waitText="props.waitText"
			@change="emit('crop', $event)"
			@gestureStart="emit('gestureStart')"
			@gestureEnd="emit('gestureEnd')" />
	</div>
</template>

<style scoped>
.edit-stage {
	position: relative;
	display: flex;
	overflow: hidden;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 0;
	min-height: 0;
	touch-action: none;
	-webkit-user-select: none;
	user-select: none;
}

.edit-stage__preview {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
}

.edit-stage__photo--waiting {
	visibility: hidden;
}

.edit-stage__photo {
	flex: none;
	max-width: none;
	transform-origin: center;
}
</style>
