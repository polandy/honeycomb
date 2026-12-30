<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { HotkeyIntent } from '../logic/hotkeys.ts'
import type { TurnDirection } from '../logic/orientation.ts'
import type { Writability } from '../logic/writability.ts'
import type { PhotoLoupeEmits, PhotoLoupeProps } from '../loupe/photo-loupe-props.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'

import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import ActionBar from './ActionBar.vue'
import GestureGuide from './GestureGuide.vue'
import LoupeBar from './LoupeBar.vue'
import LoupeEdges from './LoupeEdges.vue'
import LoupeEmpty from './LoupeEmpty.vue'
import LoupeEndCard from './LoupeEndCard.vue'
import LoupeFilmstrip from './LoupeFilmstrip.vue'
import LoupeInfo from './LoupeInfo.vue'
import LoupeNavButtons from './LoupeNavButtons.vue'
import LoupeStage from './LoupeStage.vue'
import LoupeStatusLine from './LoupeStatusLine.vue'
import LoupeTitleRow from './LoupeTitleRow.vue'
import PanelDivider from './PanelDivider.vue'
import PickRestButton from './PickRestButton.vue'
import PickToggle from './PickToggle.vue'
import RejectRestButton from './RejectRestButton.vue'
import { imageUrl as apiImageUrl } from '../api/index.ts'
import { VIEW_PRESETS } from '../logic/browse-preset.ts'
import { FILMSTRIP_THUMB } from '../logic/filmstrip.ts'
import { imageMember, isEmbeddedPreview, loupeSources } from '../logic/image-tiers.ts'
import { NO_SWIPES } from '../logic/loupe-gesture.ts'
import { EVERYTHING } from '../logic/opened-source.ts'
import { fileKind, hasRaw } from '../logic/pair-badge.ts'
import { DIVIDER_WIDTH, FLAG_RAIL, INFO_PANEL, INFO_SHEET_QUERY } from '../logic/panel-width.ts'
import { isVideoEntry } from '../logic/video.ts'
import { useLoupeDecisions } from '../loupe/loupe-decisions.ts'
import { useLoupePanels } from '../loupe/loupe-panels.ts'
import { decodeSource, usePrefetch } from '../loupe/loupe-prefetch.ts'
import { useLoupeControls } from '../loupe/use-loupe-controls.ts'
import { useLoupeLookalikes } from '../loupe/use-loupe-lookalikes.ts'
import { useLoupePaging } from '../loupe/use-loupe-paging.ts'
import { useLoupeSeries } from '../series/loupe-series.ts'
import { notInSeriesHint } from '../series/not-in-series.ts'
import { useSeriesHint } from '../series/series-hint.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { toggleBrowserFullscreen } from '../shared/fullscreen.ts'
import { LOUPE_IDLE_MS, useIdle } from '../shared/idle.ts'
import { t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { ignoreOpeningTap } from '../shared/opening-tap.ts'

const props = withDefaults(defineProps<PhotoLoupeProps>(), {
	seriesOf: () => new Map(),
	seriesSettled: true,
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
	undoable: null,
	flagCounts: null,
	status: null,
	context: null,
	mode: null,
})

const emit = defineEmits<PhotoLoupeEmits>()
ignoreOpeningTap()
/** Paging, and whether the end card shows over the last photo (LOUPE-001.37). */
const { endShown, go, forward } = useLoupePaging(props, (index) => emit('update:index', index))

const root = useTemplateRef<HTMLElement>('root')
const stage = useTemplateRef<InstanceType<typeof LoupeStage>>('stage')
/** Whether the view shows no photo: the bar stays, disabled, and no part about a photo shows (LOUPE-002.31). */
const empty = computed(() => props.pictures.length === 0)
const panels = useLoupePanels(props.storage, props.viewState, useMediaQuery(INFO_SHEET_QUERY))
const { infoOpen, infoWidth, navigationShown, gestureGuideSeen } = panels
const seriesHint = useSeriesHint(panels, () => props.seriesOf.has(props.pictures[props.index]!), () => props.seriesSettled)
const filmstripOpen = ref(true)
/** Whether the loupe shows file kinds: not in a set without any RAW (LOUPE-001.36, GRID-001.28). */
const kindsShown = computed(() => props.fileKinds && hasRaw(props.pictures))
const stripPinned = computed(() => filmstripOpen.value && props.settings.filmstripPinned)
const chromeFree = ref(false)
const zoom = ref<number | null>(null)
const overlays = useIdle(props.schedule, LOUPE_IDLE_MS, () => empty.value || seriesHint.shown.value || Boolean(document.activeElement?.closest('.photo-loupe__overlay, .action-bar__row')))
const prefetcher = usePrefetch(props.decode)
/** Whether the loupe has the reject-first layout, bar or edges, shown or hidden. */
const rejectFirst = ref(false)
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
	atEnd: () => void (rejectFirst.value && forward()),
})

const picture = computed(() => props.pictures[props.index]!)
const isVideo = computed(() => !empty.value && picture.value.rendered !== null && isVideoEntry(picture.value.rendered))
const rotatable = computed(() => props.capabilities.rotate && !empty.value && !isVideo.value)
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
	rejectRest: (series, shown) => emit('rejectRest', series, shown),
	notInSeries: () => emit('toast', { message: notInSeriesHint(), action: null }),
})
/** The shown photo's copies and similar photos, looked up after a dwell where the source offers it (LOUPE-001.44). */
const lookalikes = useLoupeLookalikes({ member: () => (props.capabilities.similarity && !isVideo.value && !empty.value ? imageMember(picture.value) : null), fetch: props.lookalikesOf, schedule: props.schedule })
/** The series' other pictures, each offered for the two-photo compare (SERIES-010.13). */
const others = computed(() => (props.capabilities.series ? (loupeSeries.series.value?.members ?? []).filter((member) => member !== picture.value) : []))
const sourcesAt = (index: number) => loupeSources(imageMember(props.pictures[index]!), props.imageUrl)

watch(() => props.index, (index) => empty.value || prefetcher.prefetchAround(index, props.pictures.length, sourcesAt), { immediate: true })
watch(seriesHint.shown, (shown) => shown && overlays.wake())

const { painted, inCull, controls, barShown, edgesShown, flagButtonsShown, reject } = useLoupeControls({
	props,
	picture,
	flag: () => decisions.common.value.flag,
	ended: () => endShown.value,
	chromeFree: () => chromeFree.value,
	rejectShown: () => void decisions.decide({ kind: 'flag', flag: 'rejected' }),
	barShownChanged: (shown) => {
		rejectFirst.value = shown
		emit('barShown', shown)
	},
})
// An emptied view has no stage left to bring hidden overlays back.
watch(empty, (none) => {
	if (none) {
		painted.value = false
		zoom.value = null
		chromeFree.value = false
		overlays.wake()
	}
})

/** Takes back the latest step; the screen shows its photo (LOUPE-002.25). */
function undo() {
	endShown.value = false
	emit('undo')
}

/** Closes the end card on the last photo and gives the keys back to the loupe (BROWSE-003.24). */
const backFromEnd = () => dismissAndFocus(() => (endShown.value = false))

/** Whether the folder's end card shows, which only its buttons and Esc leave (BROWSE-003.24). */
const folderCardShown = () => endShown.value && props.folderEnd !== null
const page = (index: () => number) => () => void (folderCardShown() || go(index()))
/** Runs an action on the shown photo, where the view has one. */
const onPhoto = <T>(action: () => T) => () => (empty.value ? false : action())

/** The loupe's keys (`docs/dev/plan.md` Keyboard shortcuts); the app's dispatcher runs them. */
const hotkeys: HotkeyHandlers = {
	previous: page(() => props.index - 1),
	next: onPhoto(forward),
	up: page(() => props.index - 1),
	down: onPhoto(forward),
	first: page(() => 0),
	last: page(() => props.pictures.length - 1),
	close: () => (folderCardShown() ? backFromEnd() : seriesHint.shown.value ? seriesHint.dismiss() : emit('close')),
	grid: () => emit('close'),
	header: onPhoto(() => void (chromeFree.value = !chromeFree.value)),
	fullscreen: () => props.toggleFullscreen(root.value!),
	zoom: onPhoto(() => stage.value!.toggleZoom()),
	'zoom-in': onPhoto(() => stage.value!.toggleZoom(false)),
	'zoom-out': onPhoto(() => stage.value!.toggleZoom(true)),
	info: () => panels.setInfoOpen(!infoOpen.value),
	'info-overlay': onPhoto(() => stage.value!.stepInfoOverlay()),
	'flag-buttons': () => decisions.setFlagButtonsShown(!props.settings.flagButtonsShown, true),
	...(props.undoable !== null && { undo }),
	...(props.capabilities.rotate && { 'rotate-left': () => turn('left'), 'rotate-right': () => turn('right') }),
	...(props.capabilities.tags && { tag: onPhoto(() => emit('tag', picture.value)) }),
	...(props.capabilities.similarity && { lookalikes: onPhoto(() => void (isVideo.value || emit('openLookalikes', picture.value))) }),
	...(props.capabilities.series && { compare: onPhoto(() => loupeSeries.compareAt(props.index)), 'pick-rest': onPhoto(loupeSeries.pickRest) }),
	decide: (intent, advance) => (intent.kind !== 'keepRaw' || props.capabilities.keepRaw) && !waitsForPaint(intent) && decisions.decideByKey(intent, advance),
}

/** Turns the shown picture by key; a video does not turn (LOUPE-001.45). */
function turn(direction: TurnDirection) {
	return rotatable.value && emit('rotate', picture.value, direction)
}

/** Whether a reject by key waits for the photo to paint, under the bar only (LOUPE-002.28). */
function waitsForPaint(intent: HotkeyIntent) {
	return controls.value.rejectFirst && intent.kind === 'flag' && intent.flag === 'rejected' && !controls.value.rejectActs
}

defineExpose({ hotkeys, lookalikes })

/** Dismisses the gesture guide or the first-series hint and gives the keys back to the loupe. */
function dismissAndFocus(dismiss: () => void) {
	dismiss()
	root.value!.focus()
}

/** The guide opens inside `.photo-loupe`, which exists only once the loupe is mounted. */
const mounted = ref(false)
onMounted(() => {
	mounted.value = true
	if (gestureGuideSeen.value || props.viewOnly) {
		root.value!.focus()
	}
})
</script>

<template>
	<div
		ref="root"
		class="photo-loupe"
		:data-tips-off="overlays.idle.value || undefined"
		:class="{ 'photo-loupe--idle': overlays.idle.value, 'photo-loupe--chrome-free': chromeFree, 'photo-loupe--below-header': navigationShown && !chromeFree, 'photo-loupe--ended': endShown }"
		:style="{ '--photo-loupe-panel': `${infoOpen && !empty ? infoWidth + DIVIDER_WIDTH : 0}px`, '--photo-loupe-rail': `${flagButtonsShown ? FLAG_RAIL : 0}px`, '--photo-loupe-bar': barShown ? 'var(--loupe-bar-height)' : '0px', '--photo-loupe-strip': stripPinned ? 'var(--photo-loupe-filmstrip-height)' : '0px', '--photo-loupe-overlay-strip': filmstripOpen && !stripPinned ? 'var(--photo-loupe-filmstrip-height)' : '0px', '--photo-loupe-filmstrip': filmstripOpen ? 'var(--photo-loupe-filmstrip-height)' : '0px', '--photo-loupe-filmstrip-height': `${FILMSTRIP_THUMB}px` }"
		role="dialog"
		:aria-modal="!navigationShown"
		:aria-label="t('honeycomb', 'Loupe')"
		tabindex="-1"
		data-hotkeys-screen
		:data-series-hint="seriesHint.decision.value"
		@pointermove="$event.pointerType === 'mouse' && overlays.wake()">
		<div class="photo-loupe__top" :class="stripPinned || controls.rejectFirst ? 'photo-loupe__top--pinned' : 'photo-loupe__overlay'">
			<LoupeTitleRow
				:picture="empty ? null : picture"
				:name="empty ? '' : picture.baseName"
				:mode="props.mode"
				:context="props.context"
				:index="props.index"
				:count="props.pictures.length"
				:counter="props.counter"
				:movable="props.capabilities.move && !empty"
				:downloadable="props.capabilities.download && !empty"
				:rotatable="rotatable"
				:zoomable="!isVideo && !empty"
				:downloadBusy="props.downloadBusy"
				:zoom="zoom"
				:infoOpen="infoOpen"
				:filmstripOpen="filmstripOpen"
				:navigationShown="navigationShown"
				:flagButtonsShown="props.viewOnly ? null : settings.flagButtonsShown"
				:series="loupeSeries.place.value"
				:seriesHint="seriesHint.shown.value"
				:unsaved="!empty && picture === props.unsaved"
				:embeddedPreview="!empty && isEmbeddedPreview(picture)"
				:kind="!empty && kindsShown ? fileKind(picture, props.decisionOf(picture).keepRaw) : null"
				:flags="inCull ? props.flagCounts : null"
				:results="props.results === null ? null : { running: props.results.running }"
				:lookalikes="lookalikes.chip.value"
				:compareWith="others.map((other) => other.baseName)"
				v-on="overlays.control"
				@compareSeries="loupeSeries.compareAt(props.index)"
				@openLookalikes="emit('openLookalikes', picture)"
				@retryLookalikes="lookalikes.retry"
				@compareWith="emit('compareTwo', loupeSeries.series.value!.members, picture, others[$event]!)"
				@dismissSeriesHint="dismissAndFocus(seriesHint.dismiss)"
				@close="emit('close')"
				@openContext="emit('openContext', $event)"
				@showInFolder="emit('showInFolder')"
				@switchView="emit('switchView')"
				@move="emit('move')"
				@download="emit('download')"
				@rotate="emit('rotate', picture, $event)"
				@toggleZoom="stage!.toggleZoom()"
				@toggleFullscreen="props.toggleFullscreen(root!)"
				@update:infoOpen="panels.setInfoOpen"
				@update:filmstripOpen="filmstripOpen = $event"
				@update:navigationShown="panels.setNavigationShown"
				@update:flagButtonsShown="decisions.setFlagButtonsShown">
				<template #saveState="slotProps">
					<slot name="saveState" v-bind="slotProps" />
				</template>
			</LoupeTitleRow>
		</div>
		<div class="photo-loupe__main">
			<LoupeStatusLine
				v-if="controls.rejectFirst"
				class="photo-loupe__status"
				:status="props.status"
				@retry="emit('retry')" />
			<LoupeEmpty v-if="empty" class="photo-loupe__stage" @grid="emit('close')" />
			<LoupeStage
				v-else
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
				:info="{ decision: props.decisionOf(picture), counter: props.counter }"
				@page="$event > 0 ? forward() : go(props.index + $event)"
				@overlays="overlays.toggle"
				@chromeFree="chromeFree = !chromeFree"
				@swipe="decisions.swipe"
				@painted="painted = $event"
				@update:zoom="zoom = $event" />
			<LoupeNavButtons
				v-if="!empty"
				class="photo-loupe__overlay"
				:index="props.index"
				:count="props.pictures.length"
				@page="go(props.index + $event)" />
			<template v-if="infoOpen && !empty">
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
			v-on="overlays.control"
			@select="go"
			@update:pinned="emit('updateSettings', { filmstripPinned: $event })" />
		<ActionBar
			v-if="!chromeFree && !props.viewOnly"
			layout="loupe"
			:common="decisions.common.value"
			:readOnly="!empty && props.writabilityOf(picture) === 'readOnly'"
			:noPhotos="empty"
			:flags="flagButtonsShown"
			:idle="overlays.idle.value"
			:pinned="settings.ratingRowPinned"
			:keepRaw="props.capabilities.keepRaw"
			:tags="props.capabilities.tags"
			v-on="overlays.control"
			@decide="decisions.decide"
			@tag="empty || emit('tag', picture)">
			<template v-if="controls.rejectFirst" #end>
				<span class="photo-loupe__series-slot" :aria-hidden="loupeSeries.series.value === null || undefined">
					<PickRestButton
						v-if="loupeSeries.series.value !== null"
						class="photo-loupe__pick-rest"
						secondary
						@pick="loupeSeries.pickRest" />
					<RejectRestButton
						v-if="loupeSeries.series.value !== null"
						class="photo-loupe__pick-rest"
						@reject="loupeSeries.rejectRest" />
				</span>
				<PickToggle
					v-if="controls.bar"
					:pressed="controls.pickPressed"
					:blocked="controls.pick ? null : t('honeycomb', 'No photo here to decide, or it is read only')"
					@toggle="decisions.decide({ kind: 'flag', flag: 'picked' })" />
			</template>
			<template v-else-if="loupeSeries.series.value !== null" #end>
				<PickRestButton class="photo-loupe__pick-rest" secondary @pick="loupeSeries.pickRest" />
			</template>
		</ActionBar>
		<LoupeBar
			v-if="barShown"
			class="photo-loupe__bar"
			:controls="controls"
			:painted="painted"
			v-on="overlays.control"
			@undo="undo"
			@reject="reject"
			@next="forward" />
		<LoupeEndCard
			v-if="endShown && (props.folderEnd !== null || props.results !== null)"
			:end="props.folderEnd"
			:results="props.results"
			:count="props.pictures.length"
			@previous="emit('previousFolder')"
			@next="emit('nextFolder')"
			@grid="emit('close')"
			@back="backFromEnd"
			@show="go"
			@markDone="emit('markDone')"
			@markDoneNext="emit('markDoneNext')"
			@reopen="emit('reopen')" />
		<LoupeEdges
			v-if="edgesShown"
			:controls="controls"
			:painted="painted"
			v-on="overlays.control"
			@undo="undo"
			@reject="reject"
			@next="forward"
			@pick="decisions.decide({ kind: 'flag', flag: 'picked' })" />
		<GestureGuide v-if="mounted && !gestureGuideSeen && !props.viewOnly" :swipes="swipes" @dismiss="dismissAndFocus(panels.dismissGestureGuide)" />
	</div>
</template>

<style scoped src="./photo-loupe.css" />
