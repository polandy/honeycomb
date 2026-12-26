<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Decision } from '../logic/decision.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Series } from '../logic/series.ts'
import type { ObserveSize } from '../shared/observe-size.ts'

import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import EditedMark from '../edit/EditedMark.vue'
import EditedThumb from '../edit/EditedThumb.vue'
import AppIcon from './AppIcon.vue'
import FileKindChip from './FileKindChip.vue'
import FlagMark from './FlagMark.vue'
import PreviewFallback from './PreviewFallback.vue'
import SharpestMark from './SharpestMark.vue'
import VideoMark from './VideoMark.vue'
import { useThumbEdits } from '../edit/thumb-edits.ts'
import { isDecided, isRejected } from '../logic/decision.ts'
import { FILMSTRIP_TAB, FILMSTRIP_THUMB, filmstripFrames, filmstripLayout, filmstripLeft } from '../logic/filmstrip.ts'
import { GRID_TIERS, imageMember, smallSource } from '../logic/image-tiers.ts'
import { badgeExtension, fileKind } from '../logic/pair-badge.ts'
import { isVideoEntry } from '../logic/video.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { useTurnOf } from '../shared/turn-context.ts'

const props = withDefaults(defineProps<{
	pictures: readonly Picture<SourceEntry>[]
	index: number
	decisionOf: (picture: Picture<SourceEntry>) => Decision
	/** Each picture of a series mapped to its whole series; each run in the strip gets a frame. */
	seriesOf: ReadonlyMap<Picture<SourceEntry>, Series<Picture<SourceEntry>>>
	/** The sharpest photo of each series, whose thumbnail is marked (SERIES-007.4). */
	sharpest?: ReadonlySet<Picture<SourceEntry>>
	imageUrl: ImageUrlFor
	/** Whether *Pin the filmstrip* is on; its toggle sits at the strip's end, and null shows none. */
	pinned: boolean | null
	observeSize?: ObserveSize
	/** Opens the compare on the series of the photo at that index, the frame's first; the frame's tab shows only with it (LOUPE-001.19). */
	onCompareSeries?: ((index: number) => void) | undefined
	/** Whether each thumbnail carries the file kind's two squares (LOUPE-001.36). */
	fileKinds?: boolean
}>(), { observeSize: observeElementSize, sharpest: () => new Set(), fileKinds: false, onCompareSeries: undefined })

const emit = defineEmits<{ select: [index: number], 'update:pinned': [pinned: boolean] }>()

const turnOf = useTurnOf()
const thumbEditOf = useThumbEdits()
const strip = useTemplateRef<HTMLElement>('strip')
const viewport = ref(0)
const offset = ref(0)
/** The preview URLs that did not load; a tap or a changed file asks again. */
const failed = reactive(new Set<string>())
const allFrames = computed(() => filmstripFrames(props.pictures, props.seriesOf, (picture) => isRejected(props.decisionOf(picture))))
// A tab column comes before each frame only while a listener opens the compare from it.
const tabs = computed(() => props.onCompareSeries ? allFrames.value.map((frame) => frame.first) : [])
const layout = computed(() => filmstripLayout({ index: props.index, count: props.pictures.length, viewport: viewport.value, offset: offset.value, tabs: tabs.value }))

const shown = computed(() => props.pictures.slice(layout.value.first, layout.value.end).map((picture, at) => {
	const index = layout.value.first + at
	const left = filmstripLeft(index, tabs.value)
	const onScreen = left + FILMSTRIP_THUMB > offset.value && left < offset.value + viewport.value
	const member = imageMember(picture)
	const plain = smallSource(member, props.imageUrl)
	return { picture, index, left, onScreen, edited: thumbEditOf(picture), member, plain, missing: failed.has(plain), flag: props.decisionOf(picture).flag, framed: allFrames.value.some((frame) => frame.first <= index && index < frame.end) }
}))

const tabWidth = computed(() => tabs.value.length > 0 ? FILMSTRIP_TAB : 0)
const frames = computed(() => allFrames.value
	.filter((frame) => frame.end > layout.value.first && frame.first < layout.value.end)
	.map((frame) => ({ ...frame, left: filmstripLeft(frame.first, tabs.value) - tabWidth.value, width: (frame.end - frame.first) * FILMSTRIP_THUMB + tabWidth.value, badge: `⧉ ${formatNumber(frame.count)}`, label: n('honeycomb', 'Series of {count} – compare', 'Series of {count} – compare', frame.count, { count: formatNumber(frame.count) }) })))

/** Scrolls the shown picture towards the middle of the strip. */
function centre() {
	offset.value = layout.value.centred
	strip.value!.scrollLeft = offset.value
}

let unobserve = () => {}
onMounted(() => {
	unobserve = props.observeSize(strip.value!, (width) => {
		viewport.value = width
	})
})
onBeforeUnmount(() => unobserve())
watch([() => props.index, viewport], centre, { flush: 'post' })
</script>

<template>
	<div class="loupe-filmstrip" :style="{ '--loupe-filmstrip-thumb': `${FILMSTRIP_THUMB}px`, '--loupe-filmstrip-tab': `${FILMSTRIP_TAB}px` }">
		<nav
			ref="strip"
			class="loupe-filmstrip__strip"
			:aria-label="t('honeycomb', 'Filmstrip')"
			@scroll="offset = ($event.target as HTMLElement).scrollLeft">
			<div class="loupe-filmstrip__track" :style="{ width: `${layout.width}px` }">
				<button
					v-for="item in shown"
					:key="item.member.fileId"
					type="button"
					class="loupe-filmstrip__photo"
					:class="{
						'loupe-filmstrip__photo--current': item.index === props.index,
						'loupe-filmstrip__photo--dimmed': isRejected(item) && item.index !== props.index,
						'loupe-filmstrip__photo--framed': item.framed,
					}"
					:style="{ left: `${item.left}px` }"
					:aria-label="item.edited === null ? item.picture.baseName : t('honeycomb', '{name}, edited', { name: item.picture.baseName }, undefined, PLAIN_TEXT)"
					:aria-current="item.index === props.index ? 'true' : undefined"
					v-bind="tip(item.edited === null ? item.picture.baseName : t('honeycomb', '{name}, edited', { name: item.picture.baseName }, undefined, PLAIN_TEXT))"
					@click="failed.delete(item.plain); emit('select', item.index)">
					<span v-if="item.missing" class="loupe-filmstrip__missing" aria-hidden="true">
						<PreviewFallback compact :type="badgeExtension(item.member)" />
						<VideoMark v-if="isVideoEntry(item.member)" class="loupe-filmstrip__video" />
					</span>
					<EditedThumb
						v-else
						:picture="item.picture"
						:edit="item.edited?.edit"
						:plain="item.plain"
						:tier="GRID_TIERS[0]"
						:visible="item.onScreen"
						:style="item.edited !== null || turnOf(item.picture).css === '' ? undefined : { transform: turnOf(item.picture).css }"
						@error="failed.add(item.plain)"
						@unloaded="failed.add(item.plain)" />
					<FileKindChip
						v-if="props.fileKinds"
						mini
						class="loupe-filmstrip__kind"
						:kind="fileKind(item.picture, false)" />
					<FlagMark v-if="isDecided(item)" class="loupe-filmstrip__flag" :flag="item.flag" />
					<SharpestMark v-if="props.sharpest.has(item.picture)" compact class="loupe-filmstrip__sharpest" />
					<EditedMark v-if="item.edited !== null" small class="loupe-filmstrip__edited" />
				</button>
				<div
					v-for="frame in frames"
					:key="frame.first"
					class="loupe-filmstrip__frame"
					:style="{ left: `${frame.left}px`, width: `${frame.width}px` }">
					<button
						v-if="props.onCompareSeries"
						type="button"
						class="loupe-filmstrip__tab"
						:aria-label="frame.label"
						v-bind="tip(t('honeycomb', 'Compare this series'), keyCap('compare'))"
						@click="props.onCompareSeries(frame.first)">
						{{ frame.badge }}
					</button>
				</div>
			</div>
		</nav>
		<button
			v-if="props.pinned !== null"
			type="button"
			class="loupe-filmstrip__pin"
			:aria-label="t('honeycomb', 'Pin filmstrip')"
			:aria-pressed="props.pinned"
			v-bind="tip(props.pinned ? t('honeycomb', 'Unpin filmstrip') : t('honeycomb', 'Pin filmstrip'))"
			@click="emit('update:pinned', !props.pinned)">
			<AppIcon name="pin" />
		</button>
	</div>
</template>

<style scoped>
.loupe-filmstrip {
	--loupe-filmstrip-frame: 2px;
	display: flex;
	flex: none;
	height: var(--loupe-filmstrip-thumb);
	background-color: #111;
}

.loupe-filmstrip__strip {
	flex: 1;
	min-width: 0;
	overflow-x: auto;
	overflow-y: hidden;
	scrollbar-width: none;
}

@media (prefers-reduced-motion: no-preference) {
	.loupe-filmstrip__strip {
		scroll-behavior: smooth;
	}
}

.loupe-filmstrip__track {
	position: relative;
	height: 100%;
}

/* Nextcloud's own button margins outrank a single class. */
.loupe-filmstrip .loupe-filmstrip__photo {
	position: absolute;
	top: 0;
	width: var(--loupe-filmstrip-thumb);
	height: var(--loupe-filmstrip-thumb);
	min-width: 0;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 0;
	background: none;
}

.loupe-filmstrip__photo--dimmed {
	opacity: .45;
}

/* White reads on a dark photo, the black inner edge on a bright one. */
.loupe-filmstrip__photo--current::before {
	content: '';
	position: absolute;
	inset: 0;
	z-index: 1;
	box-shadow: inset 0 0 0 3px #fff, inset 0 0 0 4px #000;
	pointer-events: none;
}

/* The frame's border is drawn over the photos' edges, so the ring moves inside it. */
.loupe-filmstrip__photo--framed::before {
	inset: var(--loupe-filmstrip-frame);
}

.loupe-filmstrip__frame {
	position: absolute;
	top: 0;
	z-index: 3;
	height: 100%;
	box-sizing: border-box;
	border: var(--loupe-filmstrip-frame) solid var(--color-primary-element);
	border-radius: 8px;
	pointer-events: none;
}

/* Nextcloud's own button sizes outrank a single class; the tab fills the frame's column, over its border. */
.loupe-filmstrip .loupe-filmstrip__tab {
	position: absolute;
	top: calc(-1 * var(--loupe-filmstrip-frame));
	bottom: calc(-1 * var(--loupe-filmstrip-frame));
	left: calc(-1 * var(--loupe-filmstrip-frame));
	width: var(--loupe-filmstrip-tab);
	min-width: 0;
	height: auto;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 8px 0 0 8px;
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 12px;
	font-weight: bold;
	white-space: nowrap;
	pointer-events: auto;
}

.loupe-filmstrip__photo img {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

/* The fallback sits at the top, so its type ends above the flag mark. */
.loupe-filmstrip__missing {
	display: flex;
	align-items: flex-start;
	justify-content: center;
	width: 100%;
	height: 100%;
	background: var(--color-background-dark);
}

/* Bottom left: the file kind chip and the flag mark take their corners, and no video is the sharpest. */
.loupe-filmstrip__video {
	position: absolute;
	inset-block-end: 1px;
	inset-inline-start: 1px;
	padding: 1px 2px;
}

.loupe-filmstrip__video :deep(.app-icon) {
	width: 10px;
	height: 10px;
}

/* Nextcloud's own button margins outrank a single class. */
.loupe-filmstrip .loupe-filmstrip__pin {
	display: flex;
	flex: none;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 100%;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: 0;
	border-inline-start: 1px solid #333;
	border-radius: 0;
	background: #111;
	color: #fff;
	opacity: .6;
}

.loupe-filmstrip__pin[aria-pressed='true'] {
	background: #333;
	opacity: 1;
}

/* In portrait the filmstrip always sits below the photo, so there is nothing to pin. */
@media (orientation: portrait) {
	.loupe-filmstrip .loupe-filmstrip__pin {
		display: none;
	}
}

.loupe-filmstrip__flag {
	position: absolute;
	z-index: 2;
	inset-block-end: 4px;
	inset-inline-end: 4px;
}

/* Top left, as in the signed-off mockup. */
.loupe-filmstrip__kind {
	position: absolute;
	z-index: 2;
	inset-block-start: 2px;
	inset-inline-start: 2px;
}

/* Top right, the corner no other mark takes. */
.loupe-filmstrip__edited {
	position: absolute;
	z-index: 2;
	inset-block-start: 4px;
	inset-inline-end: 4px;
}

/* Bottom left, clear of the flag mark (mockup quality). */
.loupe-filmstrip__sharpest {
	position: absolute;
	z-index: 2;
	inset-block-end: 4px;
	inset-inline-start: 4px;
}
</style>
