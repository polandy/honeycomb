<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Crop, EditSettings } from '../logic/edit/schema.ts'
import type { GestureAction, GesturePointer } from '../logic/loupe-gesture.ts'
import type { PinchCentre, Size, Zoom } from '../logic/loupe-zoom.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { CropView } from './crop-layout.ts'
import type { EditSource } from './edit-source.ts'
import type { Renderer } from './renderer.ts'

import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import CropOverlay from './CropOverlay.vue'
import { viewTransform } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { loupeGestures } from '../logic/loupe-gesture.ts'
import { FIT, fitSize, fullScale, isZoomed, panBy, pinchZoom, toggleZoom } from '../logic/loupe-zoom.ts'
import { displayTurn, normalOrientation } from '../logic/orientation.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { CROP_ROOM } from './crop-layout.ts'
import { pixelsOf } from './edit-painter.ts'
import { createRenderer } from './renderer.ts'
import { CONTEXT_LOST, CONTEXT_RESTORED, EditingUnavailableError, TextureTooLargeError } from './webgl-support.ts'

const props = withDefaults(defineProps<{
	/** The photo's name, which the canvas is called. */
	name: string
	/** The pixels to draw, null while they load. */
	source: EditSource | null
	settings: EditSettings
	/** Whether a slider or the crop frame is dragged, while which a coarser picture keeps up with the finger. */
	dragging: boolean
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
	observeSize?: ObserveSize
	devicePixelRatio?: () => number
}>(), { orientation: normalOrientation, loadedOrientation: normalOrientation, cropping: false, aspect: null, waitText: null, observeSize: observeElementSize, devicePixelRatio: () => window.devicePixelRatio })

const emit = defineEmits<{
	/** Whether the browser can draw: it may take the context away and give it back. */
	available: [available: boolean]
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

/** Draws with the browser's next frame, once however often it is asked. */
function schedule() {
	if (!isDue.value) {
		isDue.value = true
		frame = requestAnimationFrame(draw)
	}
}

/** Draws the photo with the settings as they are now. */
function draw() {
	isDue.value = false
	const { source } = props
	const settings = drawnSettings.value
	if (renderer !== null && source !== null && drawn.value !== null) {
		attempt(() => {
			renderer?.draw(settings, { ...viewTransform(frameOf(settings.crop, source), source, props.cropping), canvas: drawn.value! })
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
	schedule()
})
watch([() => props.settings, drawn, () => props.cropping, () => props.orientation], schedule)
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

/** Pans and pinches as in the loupe; its other gestures page or decide, which Edit does not. In the crop tool one finger belongs to the frame. */
const reactions: Reactions = {
	'pan-start': () => {
		panFrom = zoom.value
	},
	pan: ({ dx, dy }) => {
		if (!props.cropping) {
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

/** Starts a gesture and keeps its pointer when it leaves the stage. */
function onPointerDown(event: PointerEvent) {
	// The crop frame captures its pointers itself; they reach the stage from there.
	if (!props.cropping) {
		stage.value!.setPointerCapture?.(event.pointerId)
	}
	act(gestures.down(pointerOf(event)))
}

onMounted(() => {
	stopObserving = props.observeSize(stage.value!, (width, height) => {
		size.value = { width, height }
	})
	const target = canvas.value!
	attempt(() => {
		renderer = createRenderer(target)
	})
	target.addEventListener(CONTEXT_LOST, () => emit('available', false), { signal: events.signal })
	target.addEventListener(CONTEXT_RESTORED, () => {
		emit('available', true)
		schedule()
	}, { signal: events.signal })
	if (props.source !== null) {
		const { source } = props
		attempt(() => load(source, null))
		schedule()
	}
})
onBeforeUnmount(() => {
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
		@pointermove="act(gestures.move(pointerOf($event)))"
		@pointerup="act(gestures.up(pointerOf($event)))"
		@pointercancel="act(gestures.cancel(pointerOf($event)))"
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
