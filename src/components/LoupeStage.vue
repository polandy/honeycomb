<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { QualityOf } from '../hashes/quality-of.ts'
import type { Decision } from '../logic/decision.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { LoupeCounter } from '../logic/immich-paging.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { GestureAction, GesturePointer, SwipeDirection, SwipeSetting } from '../logic/loupe-gesture.ts'
import type { PinchCentre, Size, Zoom } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { ObserveSize } from '../shared/observe-size.ts'

import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import EditedPicture from '../edit/EditedPicture.vue'
import LoupeInfoOverlay from './LoupeInfoOverlay.vue'
import LoupeSwipeHint from './LoupeSwipeHint.vue'
import PreviewFallback from './PreviewFallback.vue'
import { videoUrl as apiVideoUrl } from '../api/index.ts'
import { useEditContext } from '../edit/edit-context.ts'
import { useShownEdits } from '../edit/shown-edits.ts'
import { fullLongEdge, imageMember, loupeSources } from '../logic/image-tiers.ts'
import { DEFAULT_SWIPES, loupeGestures, swipeHint } from '../logic/loupe-gesture.ts'
import { FIT, fitSize, fullScale, isZoomed, panBy, pinchZoom, refitZoom, spotOf, toggleZoom as toggledZoom, zoomPercent } from '../logic/loupe-zoom.ts'
import { badgeExtension } from '../logic/pair-badge.ts'
import { focusTileCentre } from '../logic/sharpness.ts'
import { isVideoEntry } from '../logic/video.ts'
import { useShownImages } from '../loupe/shown-images.ts'
import { t } from '../shared/l10n.ts'
import { useTurnOf } from '../shared/turn-context.ts'

const props = withDefaults(defineProps<{
	pictures: readonly Picture<SourceEntry>[]
	index: number
	imageUrl: ImageUrlFor
	/** Loads a source once; the loupe's prefetch shares it. */
	load: (src: string) => Promise<void>
	/** The sources that have loaded. */
	ready: ReadonlySet<string>
	devicePixelRatio: number
	observeSize: ObserveSize
	/** Keeps the zoom and the spot on another picture, for the series viewer (SERIES-002.3). */
	keepZoom?: boolean
	/** What each swipe sets, for the swipe hint. */
	swipes?: SwipeSetting
	/** The pictures' quality values; 100 % centres a photo's focus tile (SERIES-007.7). */
	qualityOf?: QualityOf
	/** The URL a video plays from (LOUPE-001.45). */
	videoUrl?: (path: string) => string
	/** What the info overlay says of the shown photo; without it the stage has no overlay, as in the series viewer. */
	info?: { readonly decision: Decision, readonly counter: LoupeCounter | null } | null
}>(), { keepZoom: false, swipes: () => DEFAULT_SWIPES, qualityOf: () => null, videoUrl: apiVideoUrl, info: null })

const emit = defineEmits<{
	page: [step: -1 | 1]
	overlays: []
	chromeFree: []
	swipe: [direction: SwipeDirection]
	/** The zoom in percent of the full image, null when fitted. */
	'update:zoom': [percent: number | null]
	/** Whether a preview tier of the shown photo, or its fallback, painted (LOUPE-002.28). */
	painted: [painted: boolean]
}>()

/** The aspect a photo is drawn at before its size is known. */
const DEFAULT_ASPECT = 3 / 2

const stage = useTemplateRef<HTMLElement>('stage')
const size = ref<Size>({ width: 0, height: 0 })
/** Counts the fits to the stage's size, for tests to wait on. */
const fitSeq = ref(0)
const zoom = ref<Zoom>(FIT)
/** A zoom asked for before the stage had a size; the first size applies it (LOUPE-001.49). */
let zoomWaits = false
const dragX = ref(0)
const liftY = ref(0)
/** The swipe releasing the lifted photo now makes, null when it settles back. */
const liftSwipe = ref<SwipeDirection | null>(null)
/** Aspects learnt from loaded images, by file id; they win over the listing's size. */
const aspects = reactive(new Map<PictureId, number>())
/** Sources whose image failed to load, such as a preview the server cannot render (LOUPE-001.39). */
const broken = reactive(new Set<string>())
/** The videos the browser could not play (LOUPE-001.45). */
const unplayable = reactive(new Set<PictureId>())
/** The photos an image of which has loaded. */
const loaded = reactive(new Set<PictureId>())
const images = useShownImages()
const infoOverlay = useEditContext()?.infoOverlay

const turnOf = useTurnOf()
const edits = useShownEdits(() => props.pictures.slice(Math.max(0, props.index - 1), props.index + 2))
const member = computed(() => imageMember(props.pictures[props.index]!))
const sources = computed(() => loupeSources(member.value, props.imageUrl))
const fitted = computed(() => fitSize(turnedAspect(props.pictures[props.index]!), size.value))
/** How the shown photo's edit shows, null for a photo without one. */
const edited = computed(() => edits.of(props.pictures[props.index]!))
const longEdge = computed(() => (edited.value?.frame ? Math.max(edited.value.frame.width, edited.value.frame.height) : fullLongEdge(member.value)))
const maxScale = computed(() => fullScale(longEdge.value, fitted.value, props.devicePixelRatio))
const zoomed = computed(() => isZoomed(zoom.value))
const focusTile = computed(() => props.qualityOf(props.pictures[props.index]!)?.focusTile ?? null)
const hint = computed(() => swipeHint(liftY.value, liftSwipe.value, size.value.height, props.swipes))
const slides = computed(() => [-1, 0, 1]
	.filter((offset) => props.pictures[props.index + offset] !== undefined)
	.map((offset) => {
		const picture = props.pictures[props.index + offset]!
		const shown = imageMember(picture)
		const drawn = edits.of(picture)
		const turn = drawn?.turn ?? turnOf(picture)
		const fit = fitSize(turnedAspect(picture), size.value)
		return { offset, picture, drawn, member: shown, name: picture.baseName, src: sourceOf(shown, offset === 0), width: turn.swapsAxes ? fit.height : fit.width, height: turn.swapsAxes ? fit.width : fit.height, turn: turn.css }
	}))

/** The image's transform: the zoom of the current photo, then the user's turn (LOUPE-004.2). */
function imageTransform(slide: { readonly offset: number, readonly turn: string }): string | undefined {
	const pan = slide.offset === 0 ? `translate(${zoom.value.x}px, ${zoom.value.y}px) scale(${zoom.value.scale})` : ''
	return `${pan} ${slide.turn}`.trim() || undefined
}

/** The aspect the picture shows: the loaded image's, turned by the user's rotation. */
function turnedAspect(picture: Picture<SourceEntry>): number {
	const drawn = edits.of(picture)
	const aspect = drawn?.frame ? drawn.frame.width / drawn.frame.height : aspectOf(imageMember(picture))
	return (drawn?.turn ?? turnOf(picture)).swapsAxes ? 1 / aspect : aspect
}

/** The loaded image's aspect, which is upright, else the listing's, else the default. */
function aspectOf(shown: SourceEntry): number {
	const listed = shown.width !== null && shown.height !== null ? shown.width / shown.height : DEFAULT_ASPECT
	return aspects.get(shown.fileId) ?? listed
}

/** The sharpest loaded source: the full image while zoomed, else the loupe tier, else the grid's; past a broken grid tier the full image of the current one, else null. */
function sourceOf(shown: SourceEntry, current: boolean): string | null {
	const tiers = loupeSources(shown, props.imageUrl)
	if (current && zoomed.value && props.ready.has(tiers.full)) {
		return tiers.full
	}
	if (props.ready.has(tiers.loupe)) {
		return tiers.loupe
	}
	if (!broken.has(tiers.preview)) {
		return tiers.preview
	}
	return current && !broken.has(tiers.full) ? tiers.full : null
}

watch(() => props.index, () => {
	if (!props.keepZoom) {
		zoom.value = FIT
		zoomWaits = false
	}
	dragX.value = 0
	liftY.value = 0
	liftSwipe.value = null
	images.keep(new Set(slides.value.map((slide) => slide.member.fileId)))
})
watch(() => isVideoEntry(member.value) || loaded.has(member.value.fileId) || sourceOf(member.value, true) === null, (painted) => emit('painted', painted), { immediate: true })
watch(() => (zoomed.value ? zoomPercent(zoom.value, maxScale.value) : null), (percent) => emit('update:zoom', percent), { immediate: true })
watch(() => zoomed.value && edited.value === null && sources.value.full, (full) => {
	if (full) {
		props.load(full).catch(() => undefined)
	}
})

const gestures = loupeGestures(() => ({ ...size.value, zoomed: zoomed.value }))
let panFrom: Zoom = FIT
let pinchFrom: { zoom: Zoom, centre: PinchCentre } = { zoom: FIT, centre: { x: 0, y: 0, distance: 0 } }

/** A centre relative to the stage's middle, as zooming counts it. */
function centred(centre: PinchCentre): PinchCentre {
	return { ...centre, x: centre.x - size.value.width / 2, y: centre.y - size.value.height / 2 }
}

/** Makes a change that may fit the shown photo anew, keeping the zoom's percentage and spot. */
function refit(change: () => void) {
	const from = { fitted: fitted.value, maxScale: maxScale.value }
	change()
	const kept = (each: Zoom) => refitZoom(each, from, { fitted: fitted.value, maxScale: maxScale.value }, size.value)
	zoom.value = kept(zoom.value)
	panFrom = kept(panFrom)
	pinchFrom = { ...pinchFrom, zoom: kept(pinchFrom.zoom) }
}

/** Shows the next state of the info overlay, where the stage has one. */
function stepInfoOverlay() {
	if (props.info !== null) {
		infoOverlay?.step()
	}
}

/** The gestures that carry no values. */
const plainReactions: { readonly [Kind in GestureAction['kind']]?: () => void } = {
	'two-finger-tap': () => {
		zoom.value = pinchFrom.zoom
		stepInfoOverlay()
	},
}

/** Carries out what a gesture asks for. */
function act(action: GestureAction | null) {
	if (action !== null) {
		plainReactions[action.kind]?.()
	}
	switch (action?.kind) {
		case 'page':
			dragX.value = 0
			emit('page', action.step)
			break
		case 'drag':
			dragX.value = action.dx
			break
		case 'settle':
			dragX.value = 0
			liftY.value = 0
			liftSwipe.value = null
			break
		case 'lift':
			liftY.value = action.dy
			liftSwipe.value = action.swipe
			break
		case 'swipe':
			liftY.value = 0
			liftSwipe.value = null
			emit('swipe', action.direction)
			break
		case 'overlays':
			emit('overlays')
			break
		case 'chrome-free':
			emit('chromeFree')
			break
		case 'pan-start':
			panFrom = zoom.value
			break
		case 'pan':
			zoom.value = panBy(panFrom, action.dx, action.dy, fitted.value, size.value)
			break
		case 'pinch-start':
			pinchFrom = { zoom: zoom.value, centre: centred(action.centre) }
			break
		case 'pinch':
			zoom.value = pinchZoom(pinchFrom.zoom, pinchFrom.centre, centred(action.centre), maxScale.value, fitted.value, size.value)
			break
		case 'pinch-end':
			zoom.value = zoomed.value ? zoom.value : FIT
			break
	}
}

/** The pointer as the gestures take it, relative to the stage. */
function pointerOf(event: PointerEvent): GesturePointer {
	const rect = stage.value!.getBoundingClientRect()
	const type = event.pointerType === 'mouse' || event.pointerType === 'pen' ? event.pointerType : 'touch'
	return { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top, time: event.timeStamp, type }
}

/** Starts a gesture and keeps its pointer when it leaves the stage. */
function onPointerDown(event: PointerEvent) {
	stage.value!.setPointerCapture?.(event.pointerId)
	act(gestures.down(pointerOf(event)))
}

/** Notes that the photo painted and learns its upright aspect. */
function onLoad(fileId: PictureId, event: Event) {
	const image = event.target as HTMLImageElement
	loaded.add(fileId)
	images.take(fileId, { element: image, edited: false })
	if (image.naturalWidth > 0 && image.naturalHeight > 0) {
		refit(() => aspects.set(fileId, image.naturalWidth / image.naturalHeight))
	}
}

/** Notes that the photo's edit shows. */
function onDrawn(fileId: PictureId, canvas: HTMLCanvasElement) {
	loaded.add(fileId)
	images.take(fileId, { element: canvas, edited: true })
}

let stopObserving = () => undefined as void
onMounted(() => {
	stopObserving = props.observeSize(stage.value!, (width, height) => {
		const empty = width === 0 || height === 0
		if (empty || (width === size.value.width && height === size.value.height)) {
			return
		}
		refit(() => {
			size.value = { width, height }
		})
		fitSeq.value++
		if (zoomWaits) {
			zoomWaits = false
			toggleZoom()
		}
	})
})
onBeforeUnmount(() => stopObserving())

/** Toggles between fit and 100 % on the focus tile, else the middle; with `from`, only when zoomed is `from`, saying whether it did. */
function toggleZoom(from = zoomed.value || zoomWaits): boolean {
	if (from !== (zoomed.value || zoomWaits) || isVideoEntry(member.value)) {
		return false
	}
	if (size.value.width === 0) {
		zoomWaits = !zoomWaits
		return true
	}
	const spot = focusTile.value === null || edited.value?.cropped === true ? { x: 0, y: 0 } : spotOf(focusTileCentre(focusTile.value), fitted.value)
	zoom.value = toggledZoom(zoom.value, spot, maxScale.value, fitted.value, size.value)
	return true
}

defineExpose({ stepInfoOverlay, toggleZoom })
</script>

<template>
	<div
		ref="stage"
		class="loupe-stage"
		:data-fit-seq="fitSeq"
		:data-decoded="props.ready.size"
		data-tip-avoid
		@pointerdown="onPointerDown"
		@pointermove="act(gestures.move(pointerOf($event)))"
		@pointerup="act(gestures.up(pointerOf($event)))"
		@pointercancel="act(gestures.cancel(pointerOf($event)))"
		@contextmenu.prevent>
		<div class="loupe-stage__track" :style="{ transform: `translateX(${dragX}px) translateY(${liftY}px)` }">
			<div
				v-for="slide in slides"
				:key="slide.member.fileId"
				class="loupe-stage__slide"
				:style="{ transform: `translateX(${slide.offset * 100}%)`, visibility: slide.offset === 0 || dragX !== 0 ? undefined : 'hidden' }">
				<video
					v-if="slide.offset === 0 && isVideoEntry(slide.member) && !unplayable.has(slide.member.fileId)"
					class="loupe-stage__video"
					controls
					playsinline
					preload="metadata"
					:aria-label="slide.name"
					:src="props.videoUrl(slide.member.path)"
					:poster="loupeSources(slide.member, props.imageUrl).preview"
					@pointerdown.stop
					@error="unplayable.add(slide.member.fileId)" />
				<p
					v-else-if="slide.offset === 0 && isVideoEntry(slide.member)"
					class="loupe-stage__unplayable"
					role="status">
					{{ t('honeycomb', 'This browser can\'t play this video.') }}
				</p>
				<EditedPicture
					v-else-if="slide.drawn !== null"
					class="loupe-stage__image"
					:picture="slide.picture"
					:edit="slide.drawn.edit"
					:name="slide.name"
					:current="slide.offset === 0"
					:style="{
						width: `${slide.width}px`,
						height: `${slide.height}px`,
						transform: imageTransform(slide),
					}"
					@drawn="onDrawn(slide.member.fileId, $event)"
					@undrawn="edits.giveUp" />
				<img
					v-else-if="slide.src !== null"
					class="loupe-stage__image"
					:alt="slide.offset === 0 ? props.pictures[props.index]!.baseName : ''"
					draggable="false"
					:src="slide.src"
					:style="{
						width: `${slide.width}px`,
						height: `${slide.height}px`,
						transform: imageTransform(slide),
					}"
					@load="onLoad(slide.member.fileId, $event)"
					@error="broken.add(slide.src)">
				<PreviewFallback
					v-else
					class="loupe-stage__fallback"
					:name="slide.name"
					:type="badgeExtension(slide.member)"
					:style="{ width: `${slide.width}px`, height: `${slide.height}px` }" />
			</div>
		</div>
		<LoupeInfoOverlay
			v-if="props.info !== null"
			:pictures="props.pictures"
			:index="props.index"
			:image="images.of(member.fileId, edited !== null)"
			:decision="props.info.decision"
			:counter="props.info.counter" />
		<LoupeSwipeHint v-if="hint" :hint="hint" />
	</div>
</template>

<style scoped>
.loupe-stage {
	position: relative;
	overflow: hidden;
	touch-action: none;
	-webkit-user-select: none;
	user-select: none;
}

.loupe-stage__track,
.loupe-stage__slide {
	position: absolute;
	inset: 0;
}

.loupe-stage__slide {
	display: flex;
	overflow: hidden;
	align-items: center;
	justify-content: center;
}

.loupe-stage__video {
	width: 100%;
	height: 100%;
	object-fit: contain;
	background: #000;
}

.loupe-stage__unplayable {
	padding: 16px;
	text-align: center;
	color: var(--color-main-text);
}

.loupe-stage__image,
.loupe-stage__fallback {
	flex: none;
	max-width: none;
	transform-origin: center;
}
</style>
