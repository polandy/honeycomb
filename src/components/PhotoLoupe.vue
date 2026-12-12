<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Writability } from '../logic/writability.ts'
import type { PhotoLoupeEmits, PhotoLoupeProps } from '../loupe/photo-loupe-props.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'

import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import ActionBar from './ActionBar.vue'
import GestureGuide from './GestureGuide.vue'
import LoupeEndCard from './LoupeEndCard.vue'
import LoupeFilmstrip from './LoupeFilmstrip.vue'
import LoupeInfo from './LoupeInfo.vue'
import LoupeNavButtons from './LoupeNavButtons.vue'
import LoupeStage from './LoupeStage.vue'
import LoupeTitleRow from './LoupeTitleRow.vue'
import PanelDivider from './PanelDivider.vue'
import PickRestButton from './PickRestButton.vue'
import { imageUrl as apiImageUrl } from '../api/index.ts'
import { VIEW_PRESETS } from '../logic/browse-preset.ts'
import { FILMSTRIP_THUMB } from '../logic/filmstrip.ts'
import { imageMember, isEmbeddedPreview, loupeSources } from '../logic/image-tiers.ts'
import { NO_SWIPES } from '../logic/loupe-gesture.ts'
import { samePictures } from '../logic/loupe-pictures.ts'
import { EVERYTHING } from '../logic/opened-source.ts'
import { fileKind, hasRaw } from '../logic/pair-badge.ts'
import { DIVIDER_WIDTH, FLAG_RAIL, INFO_PANEL } from '../logic/panel-width.ts'
import { useLoupeDecisions } from '../loupe/loupe-decisions.ts'
import { useLoupePanels } from '../loupe/loupe-panels.ts'
import { decodeSource, usePrefetch } from '../loupe/loupe-prefetch.ts'
import { useLoupeSeries } from '../series/loupe-series.ts'
import { notInSeriesHint } from '../series/not-in-series.ts'
import { useSeriesHint } from '../series/series-hint.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { toggleBrowserFullscreen } from '../shared/fullscreen.ts'
import { LOUPE_IDLE_MS, useIdle } from '../shared/idle.ts'
import { t } from '../shared/l10n.ts'
import { observeElementSize } from '../shared/observe-size.ts'

const props = withDefaults(defineProps<PhotoLoupeProps>(), {
	seriesOf: () => new Map(),
	qualityOf: () => null,
	tagsOf: () => [],
	writabilityOf: (): Writability => 'writable',
	staleSidecarOf: () => false,
	sidecarsLoadingOf: () => false,
	imageUrl: apiImageUrl,
	decode: decodeSource,
	schedule: browserSchedule,
	toggleFullscreen: toggleBrowserFullscreen,
	devicePixelRatio: () => window.devicePixelRatio,
	observeSize: observeElementSize,
	capabilities: () => EVERYTHING,
	counter: null,
	downloadBusy: false,
	fileKinds: true,
	preset: () => VIEW_PRESETS.cull,
	folderEnd: null,
	results: null,
})

const emit = defineEmits<PhotoLoupeEmits>()

const root = useTemplateRef<HTMLElement>('root')
const stage = useTemplateRef<InstanceType<typeof LoupeStage>>('stage')
const panels = useLoupePanels(props.storage, props.viewState)
const { infoOpen, infoWidth, navigationShown, gestureGuideSeen } = panels
const seriesHint = useSeriesHint(panels, () => props.seriesOf.has(props.pictures[props.index]!))
const filmstripOpen = ref(true)
/** Whether the loupe shows file kinds: not in a set without any RAW (LOUPE-001.36, GRID-001.28). */
const kindsShown = computed(() => props.fileKinds && hasRaw(props.pictures))
const stripPinned = computed(() => filmstripOpen.value && props.settings.filmstripPinned)
const chromeFree = ref(false)
const zoom = ref<number | null>(null)
const overlays = useIdle(props.schedule, LOUPE_IDLE_MS, () => seriesHint.shown.value || Boolean(document.activeElement?.closest('.photo-loupe__overlay, .action-bar__row')))
const prefetcher = usePrefetch(props.decode)
const decisions = useLoupeDecisions({
	pictures: () => props.pictures,
	index: () => props.index,
	decisionOf: props.decisionOf,
	decidedOf: props.decidedOf,
	decide: (intent, shown) => emit('decide', intent, shown),
	go: (index) => go(index),
	setFlagButtonsShown: (shown) => emit('updateSettings', { flagButtonsShown: shown }),
	swipes: () => props.settings.swipes,
	autoAdvance: () => props.settings.autoAdvance && props.preset.autoAdvance,
	swipeDecides: () => props.preset.swipeDecides,
	toast: (toast) => emit('toast', toast),
	allDecided: () => emit('allDecided'),
})

const picture = computed(() => props.pictures[props.index]!)
/** The swipes the stage hints at and the guide shows: none in Browse. */
const swipes = computed(() => (props.preset.swipeDecides ? props.settings.swipes : NO_SWIPES))
const loupeSeries = useLoupeSeries({
	pictures: () => props.pictures,
	picture: () => picture.value,
	seriesOf: () => props.seriesOf,
	qualityOf: (shown) => props.qualityOf(shown),
	dismissHint: () => seriesHint.dismiss(),
	compare: (series, shown) => emit('compareSeries', series, shown),
	pickRest: (series, shown) => emit('pickRest', series, shown),
	notInSeries: () => emit('toast', { message: notInSeriesHint(), action: null }),
})
/** The series' other pictures, each offered for the two-photo compare (SERIES-010.13). */
const others = computed(() => (props.capabilities.series ? (loupeSeries.series.value?.members ?? []).filter((member) => member !== picture.value) : []))
const sourcesAt = (index: number) => loupeSources(imageMember(props.pictures[index]!), props.imageUrl)

watch(() => props.index, (index) => prefetcher.prefetchAround(index, props.pictures.length, sourcesAt), { immediate: true })
watch(seriesHint.shown, (shown) => shown && overlays.wake())

/** Whether the end card shows over the last photo (LOUPE-001.37). */
const endShown = ref(false)
// The folder's name, not the object: its counts update while the card shows.
watch([() => props.index, () => props.folderEnd?.folder], () => void (endShown.value = false))
// The list is rebuilt on every recompute; only other pictures hide the card.
watch(() => props.pictures, (after, before) => void (samePictures(before, after) || (endShown.value = false)))

/** Shows the picture at `index` if there is one. */
function go(index: number) {
	endShown.value = false
	if (index >= 0 && index < props.pictures.length && index !== props.index) {
		emit('update:index', index)
	}
}

/** Pages forward; past the last photo shows the end card, which only its buttons act on (BROWSE-003.2, SEARCH-003.16). */
function forward() {
	if (props.index < props.pictures.length - 1 || (props.folderEnd === null && props.results === null)) {
		go(props.index + 1)
	} else {
		endShown.value = true
	}
}

/** The loupe's keys (`docs/dev/plan.md` Keyboard shortcuts); the app's dispatcher runs them. */
const hotkeys: HotkeyHandlers = {
	previous: () => go(props.index - 1),
	next: forward,
	up: () => go(props.index - 1),
	down: forward,
	first: () => go(0),
	last: () => go(props.pictures.length - 1),
	close: () => (seriesHint.shown.value ? seriesHint.dismiss() : emit('close')),
	grid: () => emit('close'),
	header: () => void (chromeFree.value = !chromeFree.value),
	fullscreen: () => props.toggleFullscreen(root.value!),
	zoom: () => stage.value!.toggleZoom(),
	'zoom-in': () => stage.value!.toggleZoom(false),
	'zoom-out': () => stage.value!.toggleZoom(true),
	info: () => panels.setInfoOpen(!infoOpen.value),
	'flag-buttons': () => decisions.setFlagButtonsShown(!props.settings.flagButtonsShown, true),
	...(props.capabilities.rotate && { 'rotate-left': () => emit('rotate', picture.value, 'left'), 'rotate-right': () => emit('rotate', picture.value, 'right') }),
	...(props.capabilities.tags && { tag: () => emit('tag', picture.value) }),
	...(props.capabilities.series && { compare: () => loupeSeries.compareAt(props.index), 'pick-rest': loupeSeries.pickRest }),
	decide: (intent, advance) => (intent.kind !== 'keepRaw' || props.capabilities.keepRaw) && decisions.decideByKey(intent, advance),
}

defineExpose({ hotkeys })

/** Dismisses the gesture guide or the first-series hint and gives the keys back to the loupe. */
function dismissAndFocus(dismiss: () => void) {
	dismiss()
	root.value!.focus()
}

/** The guide opens inside `.photo-loupe`, which exists only once the loupe is mounted. */
const mounted = ref(false)
onMounted(() => {
	mounted.value = true
	if (gestureGuideSeen.value) {
		root.value!.focus()
	}
})
</script>

<template>
	<div
		ref="root"
		class="photo-loupe"
		:data-tips-off="overlays.idle.value || undefined"
		:class="{ 'photo-loupe--idle': overlays.idle.value, 'photo-loupe--chrome-free': chromeFree, 'photo-loupe--below-header': navigationShown && !chromeFree }"
		:style="{ '--photo-loupe-panel': `${infoOpen ? infoWidth + DIVIDER_WIDTH : 0}px`, '--photo-loupe-rail': `${settings.flagButtonsShown ? FLAG_RAIL : 0}px`, '--photo-loupe-strip': stripPinned ? 'var(--photo-loupe-filmstrip-height)' : '0px', '--photo-loupe-filmstrip': filmstripOpen ? 'var(--photo-loupe-filmstrip-height)' : '0px', '--photo-loupe-filmstrip-height': `${FILMSTRIP_THUMB}px` }"
		role="dialog"
		:aria-modal="!navigationShown"
		:aria-label="t('honeycomb', 'Loupe')"
		tabindex="-1"
		data-hotkeys-screen
		@pointermove="$event.pointerType === 'mouse' && overlays.wake()">
		<LoupeTitleRow
			class="photo-loupe__top"
			:class="stripPinned ? 'photo-loupe__top--pinned' : 'photo-loupe__overlay'"
			:name="picture.baseName"
			:index="props.index"
			:count="props.pictures.length"
			:counter="props.counter"
			:movable="props.capabilities.move"
			:downloadable="props.capabilities.download"
			:rotatable="props.capabilities.rotate"
			:downloadBusy="props.downloadBusy"
			:zoom="zoom"
			:infoOpen="infoOpen"
			:filmstripOpen="filmstripOpen"
			:navigationShown="navigationShown"
			:flagButtonsShown="settings.flagButtonsShown"
			:series="loupeSeries.place.value"
			:seriesHint="seriesHint.shown.value"
			:unsaved="picture === props.unsaved"
			:embeddedPreview="isEmbeddedPreview(picture)"
			:kind="kindsShown ? fileKind(picture, props.decisionOf(picture).keepRaw) : null"
			:results="props.results === null ? null : { folder: picture.folder, running: props.results.running }"
			:compareWith="others.map((other) => other.baseName)"
			@pointerdown="overlays.wake"
			@compareSeries="loupeSeries.compareAt(props.index)"
			@compareWith="emit('compareTwo', loupeSeries.series.value!.members, picture, others[$event]!)"
			@dismissSeriesHint="dismissAndFocus(seriesHint.dismiss)"
			@close="emit('close')"
			@showInFolder="emit('showInFolder')"
			@move="emit('move')"
			@download="emit('download')"
			@rotate="emit('rotate', picture, $event)"
			@toggleZoom="stage!.toggleZoom()"
			@toggleFullscreen="props.toggleFullscreen(root!)"
			@update:infoOpen="panels.setInfoOpen"
			@update:filmstripOpen="filmstripOpen = $event"
			@update:navigationShown="panels.setNavigationShown"
			@update:flagButtonsShown="decisions.setFlagButtonsShown">
			<template #saveState>
				<slot name="saveState" />
			</template>
		</LoupeTitleRow>
		<div class="photo-loupe__main">
			<LoupeStage
				ref="stage"
				class="photo-loupe__stage"
				:pictures="props.pictures"
				:index="props.index"
				:imageUrl="props.imageUrl"
				:load="prefetcher.load"
				:ready="prefetcher.ready"
				:devicePixelRatio="props.devicePixelRatio"
				:observeSize="props.observeSize"
				:swipes="swipes"
				:qualityOf="props.qualityOf"
				@page="$event > 0 ? forward() : go(props.index + $event)"
				@overlays="overlays.toggle"
				@chromeFree="chromeFree = !chromeFree"
				@swipe="decisions.swipe"
				@update:zoom="zoom = $event" />
			<LoupeNavButtons
				class="photo-loupe__overlay"
				:index="props.index"
				:count="props.pictures.length"
				@page="go(props.index + $event)" />
			<template v-if="infoOpen">
				<PanelDivider
					class="photo-loupe__panel"
					:width="infoWidth"
					:limits="INFO_PANEL"
					:label="t('honeycomb', 'Resize info panel')"
					@update:width="panels.setInfoWidth" />
				<LoupeInfo
					class="photo-loupe__panel"
					:style="{ width: `${infoWidth}px` }"
					:picture="picture"
					:folderSet="props.folderSet"
					:decision="props.decisionOf(picture)"
					:tags="props.tagsOf(picture)"
					:writability="props.writabilityOf(picture)"
					:staleSidecar="props.staleSidecarOf(picture)"
					:loading="props.sidecarsLoadingOf(picture)"
					:sharpness="loupeSeries.sharpness.value"
					:writeState="props.writeStateOf?.(picture) ?? null" />
			</template>
		</div>
		<LoupeFilmstrip
			v-if="filmstripOpen"
			class="photo-loupe__filmstrip"
			:class="settings.filmstripPinned ? 'photo-loupe__filmstrip--pinned' : 'photo-loupe__overlay'"
			:pictures="props.pictures"
			:index="props.index"
			:decisionOf="props.decisionOf"
			:seriesOf="props.seriesOf"
			:sharpest="loupeSeries.sharpest.value"
			:imageUrl="props.imageUrl"
			:observeSize="props.observeSize"
			:pinned="settings.filmstripPinned"
			:fileKinds="kindsShown"
			:onCompareSeries="loupeSeries.compareAt"
			@pointerdown="overlays.wake"
			@select="go"
			@update:pinned="emit('updateSettings', { filmstripPinned: $event })" />
		<ActionBar
			v-if="!chromeFree"
			layout="loupe"
			:common="decisions.common.value"
			:readOnly="props.writabilityOf(picture) === 'readOnly'"
			:flags="settings.flagButtonsShown"
			:idle="overlays.idle.value"
			:pinned="settings.ratingRowPinned"
			:keepRaw="props.capabilities.keepRaw"
			:tags="props.capabilities.tags"
			@pointerdown="overlays.wake"
			@decide="decisions.decide"
			@tag="emit('tag', picture)">
			<template v-if="loupeSeries.series.value !== null" #end>
				<PickRestButton class="photo-loupe__pick-rest" secondary @pick="loupeSeries.pickRest" />
			</template>
		</ActionBar>
		<LoupeEndCard
			v-if="endShown && (props.folderEnd !== null || props.results !== null)"
			:end="props.folderEnd"
			:results="props.results"
			:count="props.pictures.length"
			@previous="emit('previousFolder')"
			@next="emit('nextFolder')"
			@grid="emit('close')"
			@markDone="emit('markDone')"
			@markDoneNext="emit('markDoneNext')"
			@reopen="emit('reopen')" />
		<GestureGuide v-if="mounted && !gestureGuideSeen" :swipes="swipes" @dismiss="dismissAndFocus(panels.dismissGestureGuide)" />
	</div>
</template>

<style scoped src="./photo-loupe.css" />
