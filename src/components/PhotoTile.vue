<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TileSeriesPlace } from '../grid/tile-series.ts'
import type { Decision } from '../logic/decision.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LoadQueue, QueuedLoad } from '../logic/load-queue.ts'
import type { Picture } from '../logic/pairing.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { TileBadges } from './tile-badges.ts'

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import EditedMark from '../edit/EditedMark.vue'
import EditedThumb from '../edit/EditedThumb.vue'
import AppIcon from './AppIcon.vue'
import FileKindChip from './FileKindChip.vue'
import FlagMark from './FlagMark.vue'
import PreviewFallback from './PreviewFallback.vue'
import ShakeHint from './ShakeHint.vue'
import StarRating from './StarRating.vue'
import TilePills from './TilePills.vue'
import VideoMark from './VideoMark.vue'
import { imageUrl as apiImageUrl, videoUrl as apiVideoUrl } from '../api/index.ts'
import { COLOUR_LABEL_SWATCHES, colourLabelName } from '../cull/colour-labels.ts'
import { useThumbEdits } from '../edit/thumb-edits.ts'
import { seriesBadge, seriesLabelParts } from '../grid/tile-series.ts'
import { isDecided, UNDECIDED } from '../logic/decision.ts'
import { GRID_TIERS, imageMember, loadPriority, sharpTier, smallSource, tierSource } from '../logic/image-tiers.ts'
import { nameParts } from '../logic/name-bar.ts'
import { badgeExtension, fileKind } from '../logic/pair-badge.ts'
import { pictureShakeRisk } from '../logic/shake-risk.ts'
import { formatDuration, isVideoEntry } from '../logic/video.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { useTurnOf } from '../shared/turn-context.ts'
import { readBrowserVideoDuration } from '../shared/video-duration.ts'
import { fileKindWords } from './file-kind-words.ts'

const props = withDefaults(defineProps<{
	picture: Picture<SourceEntry>
	/** The tile's edge in CSS pixels. */
	size: number
	imageUrl?: ImageUrlFor
	/** The URL a video's metadata is read from, for its duration badge (GRID-001.37). */
	videoUrl?: (path: string) => string
	/** Reads a video's duration in seconds, null when the browser cannot (GRID-001.37). */
	readDuration?: (url: string) => Promise<number | null>
	/** The grid's image loads, shared by its tiles (GRID-001.15). */
	loads: LoadQueue
	/** Whether the tile is only near the viewport, not in it; its loads wait for the visible ones. */
	offscreen?: boolean
	devicePixelRatio?: number
	decision?: Decision
	selecting?: boolean
	selected?: boolean
	/** The picture's place in its series; null outside a series. */
	series?: TileSeriesPlace | null
	/** A source's pills and label in place of the file kind chip; null for a pair or a single (IMMICH-002.37). */
	badges?: TileBadges | null
	/** Whether any picture of the grid has a RAW; without one a rendered-only tile has no file kind chip (GRID-001.28). */
	rawInSet?: boolean
	/** Whether the series is settled, so the compare no longer offers it (SERIES-002.10). */
	seriesSettled?: boolean
	/** Whether a member of the series is still without its visual hash (SERIES-003.25). */
	seriesOpen?: boolean
	/** How many tags the picture has (TAGS-004.7). */
	tags?: number
	/** Whether the picture's sidecar writes still wait (XMP-003.28). */
	unsaved?: boolean
	/** Whether a move runs on the picture, which dims it (MOVE-004.41). */
	inFlight?: boolean
	/** Whether the user may not change the picture, which the lock shows (GRID-001.20). */
	readOnly?: boolean
	/** Whether the name bar above the photo shows the base name (GRID-004.4). */
	nameBar?: boolean
	/** Whether the name bar ends in the ⓘ button that opens the tile info, on touch (GRID-004.12). */
	infoButton?: boolean
	/** Raised by the grid to load a failed small preview again (GRID-001.23). */
	retry?: number
	/** The photo's place in a running trash run, null outside one (GRID-001.32). */
	trashMark?: TrashMark | null
}>(), {
	decision: () => UNDECIDED,
	series: null,
	badges: null,
	rawInSet: true,
	seriesSettled: false,
	seriesOpen: false,
	tags: 0,
	unsaved: false,
	trashMark: null,
	inFlight: false,
	readOnly: false,
	nameBar: false,
	infoButton: false,
	retry: 0,
	selecting: false,
	selected: false,
	offscreen: false,
	imageUrl: apiImageUrl,
	videoUrl: apiVideoUrl,
	readDuration: readBrowserVideoDuration,
	devicePixelRatio: () => window.devicePixelRatio,
})

const emit = defineEmits<{
	/** The badge was tapped: compare the series, or select it in selection mode (SERIES-002.13). */
	compareSeries: []
	/** The ⓘ button was tapped; the tile's element is where the tile info points (GRID-004.12). */
	info: [tile: HTMLElement]
	/** Whether the small preview failed to load, on each change (GRID-001.23). */
	imageFailed: [failed: boolean]
}>()

const turnOf = useTurnOf()
const thumbEditOf = useThumbEdits()
const member = computed(() => imageMember(props.picture))
/** The CSS transform of the user's rotation, empty for none (LOUPE-004.2). */
const turn = computed(() => turnOf(props.picture).css)
const name = computed(() => nameParts(props.picture.baseName))
const small = computed(() => smallSource(member.value, props.imageUrl))
const tier = computed(() => sharpTier(props.size, props.devicePixelRatio))
const sharp = computed(() => (tier.value === GRID_TIERS[0] ? null : tierSource(member.value, tier.value, props.imageUrl)))
/** The edit the tile shows in place of the plain preview, null for an unedited photo (EDIT-007.1). */
const edited = computed(() => thumbEditOf(props.picture))
const isEdited = computed(() => edited.value !== null)
/** The source the tile shows; null until the small preview has arrived. */
const shown = ref<string | null>(null)
/** Whether the small preview is still on its way (GRID-001.12). */
const waiting = ref(true)
/** Whether the small preview failed and the tile waits for a retry (GRID-001.23). */
const failed = ref(false)
/** Whether the background delete holds the photo, queued or on its way (DELETE-005.26). */
const inQueue = computed(() => props.trashMark === 'queued' || props.trashMark === 'moving')

/** Whether the picture is a video, which shows a play mark and its duration in place of the file kind chip, a source tile keeps its own badge (GRID-001.41). */
const isVideo = computed(() => props.badges === null && isVideoEntry(member.value))
/** The video's duration in seconds once its metadata is read; null before, or when unreadable. */
const duration = ref<number | null>(null)
const durationText = computed(() => (duration.value === null ? null : formatDuration(duration.value)))

/** Which members the picture has, as the chip shows them (GRID-001.4). */
const kind = computed(() => fileKind(props.picture, props.decision.keepRaw))

/** Whether the tile shows its file kind chip; not in a set without any RAW (GRID-001.28). */
const kindShown = computed(() => props.badges === null && !isVideo.value && (props.rawInSet || kind.value.raw.present))

// The mark's glyph, a dot as in the mockup; its meaning is the title.
const MARK = '●'
const FLAG_NAMES = { picked: () => t('honeycomb', 'Picked'), rejected: () => t('honeycomb', 'Rejected'), unflagged: () => null }
/** The decision as the label reads it; an undecided field says nothing. */
const decisionLabel = computed(() => {
	const { rating, colourLabel, flag } = props.decision
	return [
		rating > 0 ? n('honeycomb', '{count} star', '{count} stars', rating, { count: formatNumber(rating) }) : null,
		colourLabel === null ? null : t('honeycomb', 'Colour label: {name}', { name: colourLabelName(colourLabel) }, undefined, PLAIN_TEXT),
		FLAG_NAMES[flag](),
		kind.value.keepRaw ? t('honeycomb', 'Keep RAW') : null,
	].filter((part) => part !== null)
})

/** Whether the tile shows a flag, a colour label, stars, tags or the *Not saved yet* marker. */
const marked = computed(() => isDecided(props.decision) || props.decision.colourLabel !== null || props.decision.rating > 0 || props.tags > 0 || props.unsaved)

const seriesText = computed(() => seriesLabelParts(props.series, props.seriesOpen))
const seriesBadgeShown = computed(() => seriesBadge(props.series))

const label = computed(() => [
	props.picture.baseName,
	...(props.badges !== null ? [props.badges.label] : [fileKindWords(kind.value)]),
	...(props.picture.ambiguous ? [t('honeycomb', 'ambiguous name')] : []),
	...(isVideo.value ? [t('honeycomb', 'Video'), ...(durationText.value === null ? [] : [durationText.value])] : []),
	...seriesText.value,
	...decisionLabel.value,
	...(props.tags > 0 ? [n('honeycomb', '{count} tag', '{count} tags', props.tags, { count: formatNumber(props.tags) })] : []),
	...(props.unsaved ? [t('honeycomb', 'Not saved yet')] : []),
	...(pictureShakeRisk(props.picture) !== null ? [t('honeycomb', 'Shake risk')] : []),
	...(props.readOnly ? [t('honeycomb', 'Read only')] : []),
	...(failed.value ? [t('honeycomb', 'Preview failed to load')] : []),
	...(props.trashMark === 'failed' ? [t('honeycomb', 'Not moved')] : []),
	...(inQueue.value ? [t('honeycomb', 'queued for trash')] : []),
	...(isEdited.value ? [t('honeycomb', 'edited')] : []),
].join(', '))

let pending: { load: QueuedLoad, sharp: boolean } | null = null

/** Queues `url` in place of the tile's pending load and reports whether it loaded. */
function request(url: string, isSharp: boolean, settled: (loaded: boolean) => void): void {
	pending?.load.cancel()
	const current = {
		sharp: isSharp,
		load: props.loads.enqueue(url, loadPriority(!props.offscreen, isSharp), (loaded) => {
			pending = null
			settled(loaded)
		}),
	}
	pending = current
}

/** Requests the sharp tier once the small one shows; a failed one keeps the small (GRID-001.3). */
function requestSharp(): void {
	const url = sharp.value
	if (url !== null && pending === null && shown.value === small.value) {
		request(url, true, (loaded) => {
			if (loaded) {
				shown.value = url
			}
		})
	}
}

/** Loads the small preview and settles the tile on its outcome. */
function loadSmall(url: string): void {
	shown.value = null
	waiting.value = true
	failed.value = false
	request(url, false, (loaded) => {
		waiting.value = false
		shown.value = loaded ? url : null
		failed.value = !loaded
		requestSharp()
	})
}

/** Loads the plain preview, or leaves the picture to the edited thumbnail, which loads its own. */
function loadPicture(): void {
	if (!isEdited.value) {
		loadSmall(small.value)
		return
	}
	pending?.load.cancel()
	pending = null
	shown.value = null
	waiting.value = false
	failed.value = false
}

watch([small, isEdited], loadPicture, { immediate: true })
watch(failed, (isFailed, wasFailed) => {
	if (isFailed || wasFailed) {
		emit('imageFailed', isFailed)
	}
})
watch(() => props.retry, () => {
	if (failed.value) {
		loadPicture()
	}
})
watch(sharp, requestSharp)
watch(() => isVideo.value && !props.offscreen && duration.value === null ? member.value.path : null, (path) => {
	if (path !== null) {
		const url = props.videoUrl(path)
		props.loads.background(() => props.readDuration(url)).then((seconds) => {
			if (member.value.path === path) {
				duration.value = seconds
			}
		}, () => undefined)
	}
}, { immediate: true })
watch(() => props.offscreen, (offscreen) => pending?.load.prioritise(loadPriority(!offscreen, pending.sharp)))
onBeforeUnmount(() => {
	pending?.load.cancel()
	if (failed.value) {
		emit('imageFailed', false)
	}
})
</script>

<template>
	<div
		class="photo-tile"
		:class="{ 'photo-tile--selected': props.selected, 'photo-tile--failed': failed, 'photo-tile--trashing': props.trashMark === 'pending' || props.trashMark === 'current', 'photo-tile--rejected': props.decision.flag === 'rejected', 'photo-tile--in-flight': props.inFlight, 'photo-tile--queued': inQueue, 'photo-tile--moving': props.trashMark === 'moving', 'skeleton-tile': waiting }"
		:aria-label="label"
		:aria-busy="props.inFlight ? true : undefined"
		data-tip-hover-only
		:aria-selected="props.selecting ? props.selected : undefined">
		<div
			v-if="props.nameBar"
			class="photo-tile__name"
			:class="{ 'photo-tile__name--info': props.infoButton }"
			aria-hidden="true">
			<span class="photo-tile__name-head">{{ name.head }}</span><span class="photo-tile__name-tail">{{ name.tail }}</span>
		</div>
		<div class="photo-tile__photo">
			<EditedThumb
				v-if="edited !== null || shown !== null"
				:key="props.retry"
				class="photo-tile__image"
				:picture="props.picture"
				:edit="edited?.edit"
				:plain="shown ?? undefined"
				:tier="tier"
				:visible="!props.offscreen"
				:style="edited !== null || turn === '' ? undefined : { transform: turn }"
				@unloaded="failed = true" />
			<PreviewFallback
				v-if="failed"
				class="photo-tile__failed"
				aria-hidden="true"
				:name="props.picture.baseName"
				:type="badgeExtension(member)" />
			<TilePills v-if="props.badges !== null && props.badges.pills.length > 0" :pills="props.badges.pills" />
			<FileKindChip v-if="kindShown" class="photo-tile__kind" :kind="kind" />
			<VideoMark v-if="isVideo" class="photo-tile__video">
				<span v-if="durationText !== null">{{ durationText }}</span>
			</VideoMark>
			<span v-if="props.picture.ambiguous" class="photo-tile__ambiguous" aria-hidden="true">!</span>
			<span
				v-if="props.badges?.mark"
				class="photo-tile__mark"
				:title="props.badges.mark"
				aria-hidden="true">{{ MARK }}</span>
			<span v-if="props.trashMark === 'current'" class="photo-tile__trash-spinner" aria-hidden="true" />
			<span v-if="props.trashMark === 'failed'" class="photo-tile__trash">{{ t('honeycomb', 'Not moved') }}</span>
			<span v-if="inQueue" class="photo-tile__queue" aria-hidden="true"><AppIcon name="clock" />{{ props.trashMark === 'moving' ? t('honeycomb', 'moving') : t('honeycomb', 'queued') }}</span>
			<span v-if="props.readOnly" class="photo-tile__lock" aria-hidden="true"><AppIcon name="lock" /></span>
			<EditedMark v-if="isEdited" class="photo-tile__edited" />
			<button
				v-if="seriesBadgeShown !== null"
				type="button"
				class="photo-tile__series"
				:class="{ 'photo-tile__series--settled': props.seriesSettled, 'photo-tile__series--open': props.seriesOpen }"
				tabindex="-1"
				:aria-label="seriesBadgeShown.label"
				v-bind="tip(t('honeycomb', 'Compare this series'))"
				@pointerdown.stop
				@click.stop="emit('compareSeries')">
				{{ seriesBadgeShown.text }}<AppIcon v-if="seriesBadgeShown.icon !== null" :name="seriesBadgeShown.icon" />
			</button>
			<ShakeHint v-if="pictureShakeRisk(props.picture) !== null" :selecting="props.selecting" />
			<span v-if="props.selecting" class="photo-tile__check" aria-hidden="true"><AppIcon v-if="props.selected" name="check" /></span>
			<span v-if="marked" class="photo-tile__marks">
				<FlagMark v-if="isDecided(props.decision)" :flag="props.decision.flag" :class="`photo-tile__flag photo-tile__flag--${props.decision.flag}`" />
				<StarRating
					v-if="props.decision.rating > 0"
					readonly
					class="photo-tile__stars"
					:rating="props.decision.rating" />
				<span v-if="props.decision.colourLabel !== null" class="photo-tile__colour" :style="{ backgroundColor: COLOUR_LABEL_SWATCHES[props.decision.colourLabel] }" />
				<span v-if="props.tags > 0" class="photo-tile__tags" aria-hidden="true"><AppIcon name="tag" />{{ formatNumber(props.tags) }}</span>
				<span v-if="props.unsaved" class="photo-tile__unsaved" aria-hidden="true" />
			</span>
		</div>
		<button
			v-if="props.infoButton"
			type="button"
			class="photo-tile__info"
			data-tile-info-button
			tabindex="-1"
			:aria-label="t('honeycomb', 'Tile info')"
			v-bind="tip(t('honeycomb', 'Tile info'))"
			@pointerdown.stop
			@click.stop="emit('info', ($event.currentTarget as HTMLElement).closest<HTMLElement>('.photo-tile')!)">
			<AppIcon name="info" />
		</button>
	</div>
</template>

<style src="../grid/skeleton-tile.css" />

<style scoped src="./photo-tile.css" />
