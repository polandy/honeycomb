<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CropSpot } from '../logic/compare-crop.ts'
import type { Decision, Flag } from '../logic/decision.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { computed, ref } from 'vue'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCaption from '@nextcloud/vue/components/NcActionCaption'
import NcActions from '@nextcloud/vue/components/NcActions'
import ActionIcon from './ActionIcon.vue'
import AppIcon from './AppIcon.vue'
import FileKindChip from './FileKindChip.vue'
import FlagButtons from './FlagButtons.vue'
import FlagMark from './FlagMark.vue'
import SharpestMark from './SharpestMark.vue'
import StarRating from './StarRating.vue'
import { cropImageSize, cropStyle } from '../logic/compare-crop.ts'
import { isDecided } from '../logic/decision.ts'
import { gridSrcset, imageMember, loupeSources, smallSource } from '../logic/image-tiers.ts'
import { fileKind } from '../logic/pair-badge.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { useReportedMenu } from '../shared/reported-menu.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	picture: Picture<ListingEntry>
	/** The card's place in the series, from 0. */
	index: number
	active: boolean
	/** Whether the photo is the series' sharpest (SERIES-007.1). */
	sharpest?: boolean
	decision: Decision
	imageUrl: ImageUrlFor
	/** The photo's width in CSS pixels, or null before the grid is measured. */
	photoWidth: number | null
	/** The spot the photo shows at 100 %, or null while it is fitted (SERIES-001.26). */
	crop?: CropSpot | null
	/** Where the card's menu mounts: inside the loupe when opened from it. */
	container?: string
}>(), { crop: null })

const emit = defineEmits<{
	/** A tap or click on the photo; the compare tells a double tap from it. */
	tap: [event: MouseEvent]
	view: []
	/** *Remove from this series* in the card's menu (SERIES-005.10). */
	remove: []
	/** The card's menu opened or closed. */
	menu: [open: boolean]
	flag: [flag: Flag]
	/** A drag of the 100 % crop by `dx`, `dy` CSS pixels since the last one. */
	pan: [dx: number, dy: number]
}>()

const reportMenu = useReportedMenu((open) => emit('menu', open))

const MOVED_PX = 2
const member = computed(() => imageMember(props.picture))
const cropBackground = computed(() => (props.crop === null ? null : { backgroundImage: `url(${loupeSources(member.value, props.imageUrl).full})`, ...cropStyle(props.crop, cropImageSize(member.value)) }))
let drag: { x: number, y: number, moved: boolean } | null = null
const dragging = ref(false)
let dragged = false

/** Starts a crop drag. */
function onCropDown(event: PointerEvent) {
	(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
	drag = { x: event.clientX, y: event.clientY, moved: false }
	dragged = false
	dragging.value = true
}

/** Pans every crop by the pointer's move. */
function onCropMove(event: PointerEvent) {
	if (drag === null) {
		return
	}
	const dx = event.clientX - drag.x
	const dy = event.clientY - drag.y
	drag = { x: event.clientX, y: event.clientY, moved: drag.moved || Math.abs(dx) + Math.abs(dy) > MOVED_PX }
	emit('pan', dx, dy)
}

/** Ends the drag and remembers whether it moved, to swallow the click. */
function onCropUp() {
	dragged = drag?.moved ?? false
	drag = null
	dragging.value = false
}

/** A tap on the photo, but not the click that ends a drag of the crop. */
function onPhotoClick(event: MouseEvent) {
	if (dragged) {
		dragged = false
		return
	}
	emit('tap', event)
}
</script>

<template>
	<li class="series-compare__card" :class="{ 'series-compare__card--active': props.active }">
		<div class="series-compare__frame">
			<button
				type="button"
				class="series-compare__photo"
				:aria-pressed="props.active"
				:aria-label="t('honeycomb', 'Photo {i}: {name}', { i: formatNumber(props.index + 1), name: props.picture.baseName }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'Make active, double-tap to view full screen'))"
				@click="onPhotoClick"
				@keydown.enter.prevent="emit('view')">
				<span
					v-if="cropBackground !== null"
					class="series-compare__crop"
					:class="{ 'series-compare__crop--dragging': dragging }"
					:style="cropBackground"
					role="img"
					:aria-label="t('honeycomb', '100 % crop of {name}', { name: props.picture.baseName }, undefined, PLAIN_TEXT)"
					@pointerdown="onCropDown"
					@pointermove="onCropMove"
					@pointerup="onCropUp"
					@pointercancel="onCropUp" />
				<img
					v-else
					:src="smallSource(imageMember(props.picture), props.imageUrl)"
					:srcset="gridSrcset(imageMember(props.picture), props.imageUrl)"
					:sizes="props.photoWidth === null ? '33vw' : `${props.photoWidth}px`"
					alt="">
			</button>
			<button
				type="button"
				class="series-compare__full"
				:aria-label="t('honeycomb', 'View photo {i} full screen', { i: formatNumber(props.index + 1) }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'View full screen'), keyCap('open'))"
				@click="emit('view')">
				<AppIcon name="expand" />
			</button>
			<SharpestMark v-if="props.sharpest" class="series-compare__sharpest" />
			<NcActions
				class="series-compare__menu"
				forceMenu
				:container="props.container ?? 'body'"
				:ariaLabel="t('honeycomb', 'Photo {i} menu', { i: formatNumber(props.index + 1) }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'More'))"
				@update:open="reportMenu">
				<template #icon>
					<AppIcon name="more" />
				</template>
				<NcActionCaption :name="props.picture.baseName" />
				<NcActionButton closeAfterClick :description="t('honeycomb', 'It stays in the folder, with its flags')" @click="emit('remove')">
					<template #icon>
						<ActionIcon name="minus" />
					</template>
					{{ t('honeycomb', 'Remove from this series') }}
				</NcActionButton>
				<NcActionButton closeAfterClick @click="emit('view')">
					<template #icon>
						<ActionIcon name="expand" />
					</template>
					{{ t('honeycomb', 'View full screen') }}
				</NcActionButton>
			</NcActions>
		</div>
		<span class="series-compare__label">
			<span class="series-compare__name">{{ formatNumber(props.index + 1) }} · {{ props.picture.baseName }}</span>
			<FileKindChip :kind="fileKind(props.picture, props.decision.keepRaw)" />
			<StarRating :rating="props.decision.rating" readonly />
			<FlagMark v-if="isDecided(props.decision)" :flag="props.decision.flag" />
		</span>
		<FlagButtons :flag="props.decision.flag" @flag="emit('flag', $event)" />
	</li>
</template>

<style scoped>
/* Border and padding make up CARD_FRAME; with the label row and the flag buttons, CARD_CHROME_HEIGHT. */
.series-compare__card {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
	padding: 4px;
	border: 2px solid transparent;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.series-compare__card--active {
	border-color: var(--color-primary-element);
}

.series-compare__frame {
	position: relative;
}

.series-compare__photo {
	display: block;
	width: var(--series-compare-photo-width, 100%);
	padding: 0;
	border: 0;
	background: none;
	cursor: pointer;
}

/* The frame takes the row's height; the photo sits fitted in it, a crop fills it. */
.series-compare__photo img,
.series-compare__crop {
	display: block;
	width: 100%;
	height: var(--series-compare-photo-height, auto);
	aspect-ratio: 3 / 2;
	border-radius: var(--border-radius-element);
}

.series-compare__photo img {
	object-fit: contain;
}

.series-compare__crop {
	background-color: var(--color-background-darker);
	background-repeat: no-repeat;
	cursor: grab;
	touch-action: none;
}

.series-compare__crop--dragging {
	cursor: grabbing;
}

/* Always shown on a dark disc, so it reads on any photo (owner point 4). */
.series-compare__full {
	position: absolute;
	top: 6px;
	right: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background-color: rgba(0, 0, 0, .7);
	color: #fff;
	cursor: pointer;
}

/* Bottom left on the photo, clear of the menu and the full screen button (mockup quality). */
.series-compare__sharpest {
	position: absolute;
	bottom: 6px;
	left: 6px;
	pointer-events: none;
}

/* The card's menu, top left on the same dark disc (mockup series-edit). */
.series-compare__menu {
	position: absolute;
	top: 6px;
	left: 6px;
	border-radius: 50%;
	background-color: rgba(0, 0, 0, .7);
	color: #fff;
}

.series-compare__menu :deep(.action-item__menutoggle) {
	color: inherit;
}

@media (pointer: fine) {
	.series-compare__full {
		width: 34px;
		height: 34px;
	}
}

.series-compare__label {
	display: flex;
	align-items: center;
	gap: 6px;
	min-height: 24px;
	color: var(--color-main-text);
}

.series-compare__name {
	flex: 1;
	overflow: hidden;
	font-weight: bold;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
