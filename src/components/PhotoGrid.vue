<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { GridPlace, PhotoGridEmits, PhotoGridProps } from '../grid/photo-grid-props.ts'
import type { FocusMove } from '../logic/grid-layout.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useSlots, useTemplateRef, watch } from 'vue'
import GridPendingRow from './GridPendingRow.vue'
import PhotoTile from './PhotoTile.vue'
import SeriesBrackets from './SeriesBrackets.vue'
import TileInfo from './TileInfo.vue'
import { useGridPinch } from '../grid/grid-pinch.ts'
import { useGridSections } from '../grid/grid-sections.ts'
import { useJoinedPlace, useKeptFocus } from '../grid/kept-focus.ts'
import { useTileInfo } from '../grid/tile-info-flow.ts'
import { useTileSelection } from '../grid/tile-selection.ts'
import { autoScrollStep } from '../logic/auto-scroll.ts'
import { switchedFocus } from '../logic/browse-preset.ts'
import { folderLabel } from '../logic/cull.ts'
import { UNDECIDED } from '../logic/decision.ts'
import { anchoredScrollTop, focusStep, gridLayout, placeAnchor, placedScrollTop, renderedRows, revealScrollTop, stickyHeader, tileAt } from '../logic/grid-layout.ts'
import { IMAGE_LOADS_IN_FLIGHT, imageMember } from '../logic/image-tiers.ts'
import { createLoadQueue } from '../logic/load-queue.ts'
import { hasRaw } from '../logic/pair-badge.ts'
import { groupByFolder as folderGroups } from '../logic/picture-order.ts'
import { NO_SELECTION } from '../logic/selection.ts'
import { sectionGroups } from '../logic/subtree-sections.ts'
import { decodeSource } from '../loupe/loupe-prefetch.ts'
import { useGridSeries } from '../series/grid-series.ts'
import { browserFrame } from '../shared/auto-scroll-run.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { onceTrue } from '../shared/once-true.ts'

const props = withDefaults(defineProps<PhotoGridProps>(), {
	observeSize: observeElementSize,
	loadImage: decodeSource,
	selecting: false,
	selection: () => NO_SELECTION,
	decisionOf: () => UNDECIDED,
	tagsOf: () => [],
	readOnly: () => false,
	trashMarkOf: () => null,
	badgesOf: () => null,
	unsaved: null,
	inFlight: () => new Set(),
	busy: false,
	fileNames: false,
	touch: () => window.matchMedia('(pointer: coarse)').matches,
	schedule: browserSchedule,
	frame: browserFrame,
})
const emit = defineEmits<PhotoGridEmits>()

/** Whether any picture has a RAW, so a rendered-only tile's badge tells something (GRID-001.28). */
const rawInSet = computed(() => hasRaw(props.pictures))

const GAP = 8
const HEADER_HEIGHT = 40
const OVERLAY_HEIGHT = 22
const NAME_BAR = 24

const scroller = useTemplateRef<HTMLElement>('scroller')
const start = useTemplateRef<HTMLElement>('start')
/** The height of the start slot above the photos, which scrolls with them. */
const startHeight = ref(0)
/** Whether the start slot's height is known, at once without one. */
const startSized = ref(false)
const spacer = useTemplateRef<HTMLElement>('spacer')
const width = ref(0)
const height = ref(0)
const scrollTop = ref(0)
const focused = ref(0)
// The overlay keeps its band free, and a gap below it holds the first row's series bracket.
const overlayHeight = useSlots().default === undefined ? 0 : OVERLAY_HEIGHT

/** The sections of a large subtree, null for a grid of whole folders. */
const sectionList = computed(() => props.sections ?? null)
const groups = computed(() => {
	if (sectionList.value !== null) {
		return sectionGroups(sectionList.value, folderGroups(props.pictures))
	}
	return (props.groupByFolder ? folderGroups(props.pictures) : [{ folder: '', start: 0, count: props.pictures.length }]).map((group) => ({ ...group, pending: 0, state: null }))
})
const layout = computed(() => gridLayout({
	width: width.value,
	tileSize: props.tileSize,
	gap: GAP,
	headerHeight: HEADER_HEIGHT,
	groups: groups.value.map((group) => group.count),
	pending: groups.value.map((group) => group.pending),
	showHeaders: props.groupByFolder || sectionList.value !== null,
	top: overlayHeight + startHeight.value + GAP,
	nameBar: props.fileNames ? NAME_BAR : 0,
}))
const series = useGridSeries({ pictures: () => props.pictures, seriesOf: () => props.seriesOf, offered: () => props.offeredSeries, open: () => props.openSeries, groupStarts: () => groups.value.map((group) => group.start), decisionOf: (picture) => props.decisionOf(picture) })
const loads = props.loads ?? createLoadQueue(props.loadImage, IMAGE_LOADS_IN_FLIGHT, { onError: (error) => logger.error('A tile image callback failed', { error }) })
// The start slot heads the list; a folder header sticks only once it has scrolled away.
const sticky = computed(() => (scrollTop.value < startHeight.value ? null : stickyHeader(layout.value, scrollTop.value)))
const order = computed(() => props.pictures.map((picture) => imageMember(picture).fileId))
const tiles = useTileSelection({
	selecting: () => props.selecting,
	selection: () => props.selection,
	order: () => order.value,
	select: (selection) => emit('update:selection', selection),
	enterSelecting: () => emit('update:selecting', true),
	open: (id) => emit('open', order.value.indexOf(id)),
	indexAt: (x, y) => tileAt(layout.value, GAP, x - spacer.value!.getBoundingClientRect().left, y - scroller.value!.getBoundingClientRect().top + scrollTop.value),
	stepAt: (y) => autoScrollStep(y - scroller.value!.getBoundingClientRect().top, height.value),
	scrollBy,
}, props.schedule, props.frame)

/** The tiles whose small preview failed, and how often each was asked to load it again (GRID-001.23). */
const failed = new Set<number>()
const retries = reactive(new Map<number, number>())

/** Loads a failed tile again once, unless the click or key is for the selection or the tile is fine; true when it did. */
function retryFailed(id: number, event: MouseEvent | KeyboardEvent): boolean {
	if (props.selecting || !failed.has(id) || retries.has(id) || event.shiftKey || event.ctrlKey || event.metaKey) {
		return false
	}
	retries.set(id, (retries.get(id) ?? 0) + 1)
	return true
}

/** A tile's click: the one retry of a failed preview, else the selection's or the loupe's. */
function onTileClick(id: number, event: MouseEvent): void {
	if (!retryFailed(id, event)) {
		tiles.onClick(id, event)
	}
}

/** A tile's Enter or Space: the one retry of a failed preview, else the selection's or the loupe's. */
function onTileKeydown(id: number, event: KeyboardEvent): void {
	if ((event.key === 'Enter' || event.key === ' ') && retryFailed(id, event)) {
		event.preventDefault()
		return
	}
	tiles.onKeydown(id, event)
}

/** Records whether a tile's small preview failed. */
function markFailed(id: number, isFailed: boolean): void {
	failed[isFailed ? 'add' : 'delete'](id)
}

/** Scrolls the grid by `step` within its ends; false when it is already at that end. */
function scrollBy(step: number): boolean {
	const next = Math.max(0, Math.min(layout.value.totalHeight - height.value, scrollTop.value + step))
	if (next === scrollTop.value) {
		return false
	}
	scroller.value!.scrollTop = scrollTop.value = next
	return true
}

// The drag's pressed tile stays in the DOM: a touch's events keep going to the element it started on.
const rendered = computed(() => renderedRows(layout.value, scrollTop.value, height.value, Math.ceil(height.value / (layout.value.tileWidth + GAP)), tiles.dragOrigin.value))

/** The photos that hold the grid's place while `keepPlace` runs its change, else null. */
let heldPlace: { anchor: Picture<SourceEntry>, focused: Picture<SourceEntry>, offset: number } | null = null

/** Puts the held photo where it was on screen and keeps the focus on its photo or the nearest shown one (BROWSE-002.2, .3). */
function placeHeld(previous: readonly Picture<SourceEntry>[], next: readonly Picture<SourceEntry>[]): boolean {
	if (heldPlace === null) {
		return false
	}
	const anchor = switchedFocus(previous, next, heldPlace.anchor)
	const kept = switchedFocus(previous, next, heldPlace.focused)
	focused.value = kept === null ? 0 : next.indexOf(kept)
	const top = anchor === null ? 0 : placedScrollTop(layout.value, next.indexOf(anchor), heldPlace.offset, height.value)
	scrollTop.value = top
	fireAndLog(nextTick().then(() => {
		scroller.value!.scrollTop = top
	}), 'Could not keep the grid in its place')
	return true
}

const sections = useGridSections({ sections: () => sectionList.value, groups: () => groups.value, layout: () => layout.value, height: () => height.value, scrollTop, focused, scroller: () => scroller.value, reveal, near: (folders) => emit('near', folders), pictures: () => props.pictures, keyOf: (picture) => imageMember(picture).fileId })
const joined = useJoinedPlace<Picture<SourceEntry>>({ keeps: () => props.keepsPlace, layout: () => layout.value, height: () => height.value, scrollTop, focused, scroller: () => scroller.value, focusTile: () => focusTile({ preventScroll: true }) })
useKeptFocus({ pictures: () => props.pictures, focused, scroller: () => scroller.value, reveal, held: (previous, next) => placeHeld(previous, next) || sections.held(previous, next) || joined(previous, next), toTop: () => {
	scroller.value!.scrollTop = scrollTop.value = focused.value = 0
} })
watch(() => props.pictures[focused.value], (picture) => picture !== undefined && emit('focus', picture), { immediate: true })
watch(rendered, (rows) => {
	const last = rows.findLast((row) => row.kind === 'tiles')
	if (last?.kind === 'tiles') {
		emit('shown', last.first + last.count - 1)
	}
})

/** The name a group's header shows. */
function groupName(group: number): string {
	const { folder } = groups.value[group]!
	return props.folderSet === undefined ? folder : folderLabel(folder, props.folderSet)
}

/** The pictures of a tile row with their indexes. */
function rowPictures(first: number, count: number) {
	return props.pictures.slice(first, first + count).map((picture, column) => ({ picture, index: first + column, column }))
}

/** Follows the scroll position for the rendered rows; the grid's own scrolls already set it. */
function onScroll(event: Event) {
	const element = event.target as HTMLElement
	const top = element.scrollTop
	if (top !== scrollTop.value) {
		scrollTop.value = top
		emit('scroll', top, element.scrollHeight - element.clientHeight)
	}
}

const { onTouchStart, onTouchEnd } = useGridPinch({
	scroller: () => scroller.value,
	tileSize: () => props.tileSize,
	dragging: () => tiles.dragOrigin.value !== null,
	resize: (size) => emit('update:tileSize', size),
})
const { shown: info, toggle: toggleInfo } = useTileInfo(() => scroller.value, props.schedule)

// Toggling the name bars keeps the focused or the top tile in place (GRID-004.6).
watch([layout, () => props.fileNames], ([next, names], [previous, hadNames]) => {
	if (names !== hadNames) {
		const anchor = focused.value < props.pictures.length ? focused.value : null
		scroller.value!.scrollTop = scrollTop.value = anchoredScrollTop(previous, next, scrollTop.value, height.value, anchor)
	}
}, { flush: 'post' })

let stopObserving = () => undefined as void
let stopObservingStart: (() => void) | null = null
onMounted(() => {
	const element = scroller.value!
	stopObserving = props.observeSize(element, (newWidth, newHeight) => {
		width.value = newWidth
		height.value = newHeight
	})
	if (start.value !== null) {
		stopObservingStart = props.observeSize(start.value, (_width, newHeight) => {
			startHeight.value = newHeight
			startSized.value = true
		})
	}
})
onBeforeUnmount(() => {
	stopObserving()
	stopObservingStart?.()
})

/** The tile revealed before the grid had its width, revealed once it has it. */
let revealToTake: number | null = null
watch(width, (newWidth) => {
	if (newWidth !== 0 && revealToTake !== null) {
		const index = revealToTake
		revealToTake = null
		fireAndLog(reveal(index), 'reveal the photo')
	}
})

/** Scrolls the tile at `index` into view and focuses it, as after closing the loupe. */
async function reveal(index: number) {
	if (width.value === 0) {
		revealToTake = index
		return
	}
	scroller.value!.scrollTop = scrollTop.value = revealScrollTop(layout.value, index, scrollTop.value, height.value)
	focused.value = index
	await nextTick()
	focusTile()
}

let focusWaiting = false

/** Focuses the tile that takes the tab stop; waits for the tiles when none is mounted yet. */
function focusTile(options?: FocusOptions) {
	const tile = scroller.value?.querySelector<HTMLElement>('[tabindex="0"]')
	focusWaiting = tile === null || tile === undefined
	tile?.focus(options)
}

watch([layout, () => props.pictures], () => focusWaiting && focusTile(), { flush: 'post' })

/** Runs a change of the grid's pictures that keeps the focused photo and its place on screen (BROWSE-002.2). */
async function keepPlace(change: () => void) {
	const at = focused.value < props.pictures.length ? focused.value : null
	const anchor = placeAnchor(layout.value, scrollTop.value, height.value, at)
	heldPlace = anchor && { anchor: props.pictures[anchor.item]!, focused: props.pictures[at ?? anchor.item]!, offset: anchor.offset }
	try {
		change()
		await nextTick()
	} finally {
		heldPlace = null
	}
}

/** Where the grid stands now, for a grid mounted again later (SEARCH-003.11). */
function place(): GridPlace {
	const at = focused.value < props.pictures.length ? focused.value : null
	const anchor = placeAnchor(layout.value, scrollTop.value, height.value, at)
	return anchor && { anchor: order.value[anchor.item]!, offset: anchor.offset, focused: order.value[at ?? anchor.item]! }
}

/** Puts the grid back at a place `place` took, once it has its size; a place without its photo here is left (SEARCH-003.11). */
async function restorePlace(kept: GridPlace) {
	if (kept === null) {
		return
	}
	await onceTrue(() => width.value !== 0 && (start.value === null || startSized.value))
	const anchor = order.value.indexOf(kept.anchor)
	if (anchor < 0) {
		return
	}
	const at = order.value.indexOf(kept.focused)
	focused.value = at < 0 ? anchor : at
	scroller.value!.scrollTop = scrollTop.value = placedScrollTop(layout.value, anchor, kept.offset, height.value)
	await nextTick()
	scroller.value?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
}

defineExpose({
	reveal,
	keepPlace,
	place,
	restorePlace,
	/** The index of the tile that has, or last had, the focus. */
	focusedIndex: () => focused.value,
	/** Moves the focus one step, as an arrow, Home or End key does. */
	step: async (move: FocusMove) => (move === 'last' && sections.last() ? nextTick() : reveal(focusStep(layout.value, focused.value, move))),
	/** Moves the focus to the first photo of the previous or next series; it stays at either end (SERIES-002.15). */
	jumpSeries: (direction: 'previous' | 'next') => reveal(series.jump(focused.value, direction) ?? focused.value),
})
</script>

<template>
	<div class="photo-grid">
		<div class="photo-grid__overlay" :style="{ height: `${overlayHeight}px` }">
			<slot />
		</div>
		<div v-if="sticky !== null" class="photo-grid__sticky" aria-hidden="true">
			{{ groupName(sticky) }}
		</div>
		<div
			ref="scroller"
			class="photo-grid__scroller"
			role="grid"
			:aria-label="t('honeycomb', 'Photos')"
			:aria-busy="props.busy || sections.ending.value || undefined"
			@scroll.passive="onScroll"
			@touchstart.passive="onTouchStart"
			@touchend.passive="onTouchEnd"
			@touchcancel.passive="onTouchEnd"
			@pointermove="tiles.onPointerMove"
			@pointerup="tiles.onPointerEnd"
			@pointercancel="tiles.onPointerEnd"
			@contextmenu.prevent>
			<div ref="spacer" class="photo-grid__spacer" :style="{ height: `${Math.max(layout.totalHeight, startHeight)}px` }">
				<div v-if="$slots.start" ref="start" class="photo-grid__start">
					<slot name="start" />
				</div>
				<template v-for="row in rendered" :key="row.kind === 'header' ? `header-${row.group}` : row.kind === 'pending' ? `pending-${row.top}` : `row-${row.first}`">
					<div
						v-if="row.kind === 'header'"
						role="row"
						class="photo-grid__header"
						:style="{ top: `${row.top}px`, height: `${row.height}px` }">
						<span role="rowheader">{{ groupName(row.group) }}</span> <small>{{ formatNumber(groups[row.group]!.count + groups[row.group]!.pending) }}</small>
						<small v-if="groups[row.group]!.state === 'waiting' || groups[row.group]!.state === 'listing'">{{ t('honeycomb', 'listing this folder…') }}</small>
					</div>
					<div
						v-else-if="row.kind === 'pending'"
						class="photo-grid__row"
						:style="{ top: `${row.top}px`, height: `${row.height}px` }">
						<GridPendingRow
							:count="row.count"
							:tileWidth="layout.tileWidth"
							:gap="GAP"
							:failed="groups[row.group]!.state === 'failed'"
							:first="sections.firstPending.value.get(row.group) === row.top"
							@retry="emit('retrySection', groups[row.group]!.folder)" />
					</div>
					<div
						v-else
						role="row"
						class="photo-grid__row"
						:style="{ top: `${row.top}px`, height: `${row.height}px` }">
						<SeriesBrackets :brackets="series.brackets(row.first, row.count, layout.tileWidth + GAP, GAP)" />
						<PhotoTile
							v-for="{ picture, index, column } in rowPictures(row.first, row.count)"
							:key="imageMember(picture).fileId"
							role="gridcell"
							class="photo-grid__tile"
							:tabindex="index === focused ? 0 : -1"
							:style="{ left: `${column * (layout.tileWidth + GAP)}px`, width: `${layout.tileWidth}px` }"
							:data-index="index"
							:picture="picture"
							:size="layout.tileWidth"
							:nameBar="props.fileNames"
							:infoButton="props.fileNames && props.touch"
							:decision="props.decisionOf(picture)"
							:tags="props.tagsOf(picture).length"
							:unsaved="picture === props.unsaved"
							:inFlight="props.inFlight.has(picture)"
							:readOnly="props.readOnly(picture)"
							:trashMark="props.trashMarkOf(picture)"
							:badges="props.badgesOf(picture)"
							:rawInSet="rawInSet"
							:selecting="props.selecting"
							:selected="props.selection.ids.has(imageMember(picture).fileId)"
							:loads="loads"
							:offscreen="row.offscreen"
							v-bind="{ ...(props.imageUrl && { imageUrl: props.imageUrl }), ...series.tileProps(index, picture) }"
							:retry="retries.get(imageMember(picture).fileId) ?? 0"
							@focus="focused = index"
							@click="onTileClick(imageMember(picture).fileId, $event)"
							@keydown="onTileKeydown(imageMember(picture).fileId, $event)"
							@imageFailed="markFailed(imageMember(picture).fileId, $event)"
							@pointerdown="tiles.onPointerDown(imageMember(picture).fileId, $event)"
							@info="toggleInfo"
							@compareSeries="emit('compareSeries', props.seriesOf!.get(picture)!, picture)" />
					</div>
				</template>
			</div>
			<slot name="end" />
		</div>
		<TileInfo
			v-if="info !== null"
			:key="info.index"
			:picture="props.pictures[info.index]!"
			:decision="props.decisionOf(props.pictures[info.index]!)"
			:anchor="info.anchor" />
	</div>
</template>

<style scoped src="./photo-grid.css" />
