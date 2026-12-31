<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ContextTarget, LoupeContext } from '../logic/context-line.ts'
import type { LoupeCounter } from '../logic/immich-paging.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LookalikeChip } from '../logic/lookalikes.ts'
import type { StatusFit } from '../logic/loupe-status-fit.ts'
import type { TurnDirection } from '../logic/orientation.ts'
import type { FileKind } from '../logic/pair-badge.ts'
import type { Picture } from '../logic/pairing.ts'
import type { LoupeMode } from '../loupe/photo-loupe-props.ts'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EditChips from '../edit/EditChips.vue'
import ExportButton from '../edit/ExportButton.vue'
import AppIcon from './AppIcon.vue'
import FileKindChip from './FileKindChip.vue'
import InfoOverlayButton from './InfoOverlayButton.vue'
import LoupeContextLine from './LoupeContextLine.vue'
import LoupeLookalikeChip from './LoupeLookalikeChip.vue'
import LoupeMoreMenu from './LoupeMoreMenu.vue'
import ModeLabel from './ModeLabel.vue'
import SeriesHint from './SeriesHint.vue'
import TextRoom from './TextRoom.vue'
import { cutMiddle } from '../logic/context-line.ts'
import { FIT_ICONS, FIT_SHORT_PLACE, FIT_WORDS, settleStatusFit } from '../logic/loupe-status-fit.ts'
import { STEP_BUTTONS, STEP_EDIT_BUTTONS, STEP_EMBEDDED, STEP_SHOW_IN_FOLDER, useRowFit } from '../loupe/row-fit.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useFullscreenState } from '../shared/fullscreen.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { tapTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	name: string
	/** The shown picture, whose edit the chips name; absent for none. */
	picture?: Picture<SourceEntry> | null
	/** The view the loupe shows and its progress, for the mode label; null where the page has no views (BROWSE-002.18). */
	mode?: LoupeMode | null
	/** Where the shown photo comes from, after its name (LOUPE-001.41); null where the loupe names no source. */
	context?: LoupeContext | null
	/** The shown picture's index. */
	index: number
	count: number
	/** The place against the source's own total, which overrides index and count (IMMICH-002.9). */
	counter?: LoupeCounter | null
	/** Whether the source offers *Move* (IMMICH-002.17). */
	movable?: boolean
	/** Whether the source offers *Download* (DOWNLOAD-001.13). */
	downloadable?: boolean
	/** Whether the source offers *Rotate left* and *Rotate right* (LOUPE-004.1). */
	rotatable?: boolean
	/** False on a video, which has no zoom. */
	zoomable?: boolean
	/** Whether a download is being prepared. */
	downloadBusy?: boolean
	/** The zoom in percent of the full image, null when fitted. */
	zoom: number | null
	infoOpen: boolean
	filmstripOpen: boolean
	/** Whether Nextcloud's header shows above the loupe. */
	navigationShown: boolean
	flagButtonsShown: boolean | null
	/** The shown picture's place in its series, from 1, and the series' count; null outside a series (LOUPE-001.25). */
	series?: { position: number, count: number } | null
	/** Whether the first-series hint shows under the chip, which then pulses (LOUPE-001.26). */
	seriesHint?: boolean
	/** Whether the shown picture's sidecar save still waits (LOUPE-001.27). */
	unsaved?: boolean
	/** Whether the shown picture's image is the preview embedded in its RAW (LOUPE-001.28). */
	embeddedPreview?: boolean
	/** The shown picture's file kind next to its name; null where the loupe shows none (LOUPE-001.36). */
	kind?: FileKind | null
	/** Over the search results: whether the run still finds more (SEARCH-003.6); null elsewhere. */
	results?: { running: boolean } | null
	/** How many photos of the open folder set are rejected and picked, of how many, and whether none is left undecided, shown after the position in Cull; null elsewhere (LOUPE-001.40). */
	flags?: { rejected: number, picked: number, total: number, allDecided?: boolean } | null
	/** The copies and similar chip: its state, or null where the source looks nothing up (LOUPE-001.44). */
	lookalikes?: LookalikeChip | null
	/** The names of the series' other photos, for *Compare with* in More (SERIES-010.13). */
	compareWith?: readonly string[]
}>(), { picture: null, mode: null, context: null, compareWith: () => [], counter: null, movable: true, downloadable: true, rotatable: false, zoomable: true, downloadBusy: false, series: null, lookalikes: null, seriesHint: false, unsaved: false, embeddedPreview: false, kind: null, results: null, flags: null })

const emit = defineEmits<{
	close: []
	switchView: []
	/** Leads to a level of the source's path. */
	openContext: [to: ContextTarget]
	showInFolder: []
	compareSeries: []
	openLookalikes: []
	retryLookalikes: []
	compareWith: [index: number]
	dismissSeriesHint: []
	move: []
	download: []
	rotate: [direction: TurnDirection]
	toggleZoom: []
	toggleFullscreen: []
	'update:infoOpen': [open: boolean]
	'update:filmstripOpen': [open: boolean]
	'update:navigationShown': [shown: boolean]
	'update:flagButtonsShown': [shown: boolean]
}>()

/** Where the context line's filter segment leads, the one segment that names no folder. */
const FILTER_TARGET: ContextTarget['kind'] = 'grid'
/** Where the header folds its buttons into More; the series chip drops its word at the same width. */
const PHONE_QUERY = '(max-width: 520px)'

const fullscreen = useFullscreenState()
/** A phone folds fullscreen and the Nextcloud navigation into the More menu, so the row stays one line (LOUPE-001.35). */
const folded = useMediaQuery(PHONE_QUERY)
/** The numbers of the place: the shown photo's, null where only the total is known, and the total. */
const place = computed(() => ({
	position: props.results !== null || props.counter === null ? (props.count === 0 ? null : props.index + 1) : props.counter.position,
	total: props.results !== null || props.counter === null ? props.count : props.counter.total,
}))
const countText = computed(() => {
	const { position, total } = place.value
	const count = formatNumber(total)
	if (position === null) {
		return n('honeycomb', '{count} photo', '{count} photos', total, { count }, PLAIN_TEXT)
	}
	const numbers = { position: formatNumber(position), count }
	if (props.results !== null) {
		return props.results.running
			? t('honeycomb', '{position} / {count} found so far', numbers, undefined, PLAIN_TEXT)
			: t('honeycomb', '{position} / {count} results', numbers, undefined, PLAIN_TEXT)
	}
	return props.counter === null
		? t('honeycomb', '{position} of {count}', numbers, undefined, PLAIN_TEXT)
		: t('honeycomb', '{position} / {count}', numbers, undefined, PLAIN_TEXT)
})
/** The place without its total, the last thing a full row falls back to (LOUPE-001.51). */
const shortPlace = computed(() => formatNumber(place.value.position ?? place.value.total))
const flagsWords = (rejected: number, picked: number) => t('honeycomb', '{rejected} rejected · {picked} picked', { rejected: formatNumber(rejected), picked: formatNumber(picked) }, undefined, PLAIN_TEXT)
const flagsText = computed(() => props.flags === null || props.results !== null || props.counter !== null
	? null
	: flagsWords(props.flags.rejected, props.flags.picked))
/** The status line of a phone, whose content gives way to its width in the order of LOUPE-001.40. */
const statusLine = useTemplateRef<HTMLElement>('statusLine')
const fit = ref<StatusFit>(FIT_WORDS)
let fitting = false
const refitLogged = () => fireAndLog(refit(), 'fit the loupe status line')
const overflowing = () => statusLine.value !== null && statusLine.value.scrollWidth > statusLine.value.clientWidth
/** Fits the line again from the roomiest wording; a desktop row has no such line. */
async function refit() {
	if (!folded.value || statusLine.value === null || fitting) {
		return
	}
	fitting = true
	fit.value = await settleStatusFit(async (candidate) => {
		fit.value = candidate
		await nextTick()
		return overflowing()
	})
	fitting = false
}
/** The line grows at the save state's own text change; it then only moves on to the next tighter fit. */
const growth = new MutationObserver(() => {
	if (!fitting && fit.value !== FIT_SHORT_PLACE && overflowing()) {
		refitLogged()
	}
})
/** A test window has no ResizeObserver. */
const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => refitLogged())
onMounted(() => {
	if (statusLine.value !== null) {
		resize?.observe(statusLine.value)
		growth.observe(statusLine.value, { childList: true, subtree: true, characterData: true })
	}
})
onBeforeUnmount(() => {
	resize?.disconnect()
	growth.disconnect()
})
watch([() => countText.value, () => flagsText.value, () => props.kind, () => props.unsaved, () => props.flags?.allDecided, folded], () => refitLogged())
const iconFlags = computed(() => folded.value && fit.value !== FIT_WORDS)
const row = useTemplateRef<HTMLElement>('row')
const given = useRowFit(row, folded)
/** Whether fullscreen and the Nextcloud navigation, the info overlay and *Export*, and *Show in folder* are in the More menu: on a phone, or once they left the row (LOUPE-001.51). */
const inMenu = computed(() => folded.value || given.value.includes(STEP_BUTTONS))
const editInMenu = computed(() => folded.value || given.value.includes(STEP_EDIT_BUTTONS))
const folderInMenu = computed(() => folded.value || given.value.includes(STEP_SHOW_IN_FOLDER))
/** As an icon the note names itself on hover, tap and focus (LOUPE-001.28). */
const embeddedTip = computed(() => (given.value.includes(STEP_EMBEDDED) ? { tabindex: 0, ...tapTip(t('honeycomb', 'Embedded preview')) } : {}))
/** Where the row has no room for the path, the name opens the sheet with every level (LOUPE-001.41). */
const sheetOpen = ref(false)
/** Whether the row has no room even for the path's "…", so the name opens the sheet as on a phone. */
const crowded = ref(false)
const nameOpensSheet = computed(() => props.context !== null && (folded.value || crowded.value))
/** The photo's name; on an empty view the folder's, where only the name opens the path (LOUPE-002.31). */
const shownName = computed(() => (props.name === '' && nameOpensSheet.value
	? props.context!.segments.findLast(({ to }) => to?.kind !== FILTER_TARGET)?.label ?? ''
	: props.name))
const nameCut = computed(() => cutMiddle(shownName.value))
const closeLabel = computed(() => (props.results === null ? t('honeycomb', 'Close loupe') : t('honeycomb', 'Back to the results')))
const chip = useTemplateRef<HTMLButtonElement>('chip')

/** The mark that stands for a series, as on the filmstrip's frame tab. */
const SERIES_MARK = '⧉'
/** The muted mark between the name and its source. */
const NAME_SEPARATOR = '·'
</script>

<template>
	<header ref="row" class="loupe-title-row">
		<NcButton
			variant="tertiary"
			:aria-label="closeLabel"
			v-bind="tip(closeLabel, keyCap('close'))"
			@click="emit('close')">
			<template #icon>
				<AppIcon name="close" />
			</template>
		</NcButton>
		<ModeLabel
			v-if="props.mode !== null"
			:view="props.mode.view"
			:progress="props.mode.progress" />
		<div class="loupe-title-row__source">
			<h2 v-if="shownName !== ''" class="loupe-title-row__name" :aria-label="shownName">
				<button
					v-if="nameOpensSheet"
					type="button"
					class="loupe-title-row__name-button"
					:aria-label="shownName"
					:aria-expanded="sheetOpen"
					v-bind="tip(t('honeycomb', 'Show the whole path'))"
					@click="sheetOpen = !sheetOpen">
					<span class="loupe-title-row__name-head">{{ nameCut.head }}</span><span class="loupe-title-row__name-tail">{{ nameCut.tail }}</span>
				</button>
				<template v-else>
					<span class="loupe-title-row__name-head">{{ nameCut.head }}</span><span class="loupe-title-row__name-tail">{{ nameCut.tail }}</span>
				</template>
			</h2>
			<EditChips v-if="props.picture !== null" :picture="props.picture" />
			<span v-if="props.context !== null && !nameOpensSheet && shownName !== ''" class="loupe-title-row__dot" aria-hidden="true">{{ NAME_SEPARATOR }}</span>
			<LoupeContextLine
				v-if="props.context !== null"
				v-model:sheetOpen="sheetOpen"
				:segments="props.context.segments"
				:state="props.context.state"
				@crowded="crowded = $event"
				@open="emit('openContext', $event)" />
		</div>
		<div ref="statusLine" class="loupe-title-row__status" :data-fit="folded ? fit : undefined">
			<FileKindChip
				v-if="props.kind !== null"
				class="loupe-title-row__kind"
				labelled
				:kind="props.kind" />
			<span
				v-if="props.unsaved"
				class="loupe-title-row__unsaved"
				role="img"
				:aria-label="t('honeycomb', 'Not saved yet')" />
			<span v-else class="loupe-title-row__unsaved-room" aria-hidden="true" />
			<span
				v-if="props.embeddedPreview && props.zoom !== null"
				class="loupe-title-row__embedded"
				role="img"
				:aria-label="t('honeycomb', 'Embedded preview')"
				v-bind="embeddedTip"><AppIcon class="loupe-title-row__embedded-mark" name="blink" /><span class="loupe-title-row__embedded-word">{{ t('honeycomb', 'Embedded preview') }}</span></span>
			<span v-else-if="props.embeddedPreview" class="loupe-title-row__embedded-room" aria-hidden="true" />
			<span class="loupe-title-row__place">
				<span class="loupe-title-row__count"><span class="loupe-title-row__count-words">{{ countText }}</span><span class="loupe-title-row__count-short" aria-hidden="true" :data-short="shortPlace" /></span>
				<span
					v-if="flagsText !== null"
					class="loupe-title-row__flags"
					:role="iconFlags ? 'img' : undefined"
					:aria-label="iconFlags ? flagsText : undefined">
					<template v-if="iconFlags && props.flags !== null">
						<span class="loupe-title-row__flag"><AppIcon name="flagX" />{{ formatNumber(props.flags.rejected) }}</span>
						<span class="loupe-title-row__flag"><AppIcon name="flagPick" />{{ formatNumber(props.flags.picked) }}</span>
					</template>
					<template v-else-if="folded">{{ flagsText }}</template>
					<template v-else-if="props.flags !== null">
						<span class="loupe-title-row__words">{{ flagsText }}<TextRoom :text="flagsWords(props.flags.total, props.flags.total)" /></span>
						<span class="loupe-title-row__flag" aria-hidden="true"><AppIcon name="flagX" /><span class="loupe-title-row__flag-count" :data-count="formatNumber(props.flags.rejected)"><TextRoom :text="formatNumber(props.flags.total)" /></span></span>
						<span class="loupe-title-row__flag" aria-hidden="true"><AppIcon name="flagPick" /><span class="loupe-title-row__flag-count" :data-count="formatNumber(props.flags.picked)"><TextRoom :text="formatNumber(props.flags.total)" /></span></span>
					</template>
				</span>
			</span>
			<span v-if="folded && props.flags?.allDecided === true" class="loupe-title-row__decided">{{ t('honeycomb', 'All decided') }}</span>
			<slot name="saveState" :word="folded && (fit === FIT_WORDS || fit === FIT_ICONS)" />
			<LoupeLookalikeChip
				v-if="props.lookalikes !== null"
				:chip="props.lookalikes"
				@open="emit('openLookalikes')"
				@retry="emit('retryLookalikes')" />
		</div>
		<NcButton
			v-if="props.results !== null && !folded"
			class="loupe-title-row__show-in-folder"
			variant="secondary"
			v-bind="tip(t('honeycomb', 'Show in folder'))"
			@click="emit('showInFolder')">
			{{ t('honeycomb', 'Show in folder') }}
		</NcButton>
		<span v-if="props.series !== null" class="loupe-title-row__series-anchor">
			<button
				ref="chip"
				type="button"
				class="loupe-title-row__series"
				:class="{ 'loupe-title-row__series--pulse': props.seriesHint }"
				:aria-label="t('honeycomb', 'Series {position}/{count}: compare', { position: formatNumber(props.series.position), count: formatNumber(props.series.count) }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'Compare this series'), keyCap('compare'))"
				@click="emit('compareSeries')">
				{{ SERIES_MARK }} <span class="loupe-title-row__series-word">{{ t('honeycomb', 'Series') }}</span> {{ t('honeycomb', '{position}/{count}', { position: formatNumber(props.series.position), count: formatNumber(props.series.count) }, undefined, PLAIN_TEXT) }}
			</button>
			<SeriesHint
				v-if="props.seriesHint && row && chip"
				:count="props.series.count"
				:anchor="chip"
				:box="row"
				@dismiss="emit('dismissSeriesHint')" />
		</span>
		<NcButton
			v-if="props.zoomable"
			variant="tertiary"
			:aria-label="t('honeycomb', 'Toggle fit and 100 percent')"
			v-bind="tip(t('honeycomb', 'Fit / 100 %'), keyCap('zoom'))"
			:pressed="props.zoom !== null"
			@update:pressed="emit('toggleZoom')">
			<template #icon>
				<AppIcon name="zoom" />
			</template>
		</NcButton>
		<NcButton
			variant="tertiary"
			:aria-label="t('honeycomb', 'Toggle info panel')"
			v-bind="tip(t('honeycomb', 'Info panel'), keyCap('info'))"
			:pressed="props.infoOpen"
			@update:pressed="emit('update:infoOpen', $event)">
			<template #icon>
				<AppIcon name="info" />
			</template>
		</NcButton>
		<InfoOverlayButton v-if="!folded" class="loupe-title-row__edit" />
		<ExportButton v-if="!folded" class="loupe-title-row__edit" />
		<NcButton
			v-if="fullscreen.available && !folded"
			class="loupe-title-row__leaving"
			variant="tertiary"
			:aria-label="fullscreen.active.value ? t('honeycomb', 'Leave fullscreen') : t('honeycomb', 'Enter fullscreen')"
			v-bind="tip(fullscreen.active.value ? t('honeycomb', 'Leave fullscreen') : t('honeycomb', 'Enter fullscreen'), keyCap('fullscreen'))"
			:pressed="fullscreen.active.value"
			@update:pressed="emit('toggleFullscreen')">
			<template #icon>
				<AppIcon name="fullscreen" />
			</template>
		</NcButton>
		<NcButton
			v-if="!folded"
			class="loupe-title-row__leaving"
			variant="tertiary"
			:aria-label="t('honeycomb', 'Toggle Nextcloud navigation')"
			v-bind="tip(t('honeycomb', 'Nextcloud navigation'))"
			:pressed="props.navigationShown"
			@update:pressed="emit('update:navigationShown', $event)">
			<template #icon>
				<AppIcon name="menu" />
			</template>
		</NcButton>
		<LoupeMoreMenu
			:movable="props.movable"
			:downloadable="props.downloadable"
			:rotatable="props.rotatable"
			:downloadBusy="props.downloadBusy"
			:filmstripOpen="props.filmstripOpen"
			:flagButtonsShown="props.flagButtonsShown"
			:fullscreen="inMenu && fullscreen.available ? fullscreen.active.value : null"
			:navigationShown="inMenu ? props.navigationShown : null"
			:copySettings="!folded"
			:exportCopy="editInMenu"
			:infoOverlay="editInMenu"
			:compareWith="props.compareWith"
			:lookalikes="props.lookalikes !== null"
			:showInFolder="folderInMenu && props.results !== null"
			:switchFrom="props.mode?.switchable ? props.mode.view : null"
			@switchView="emit('switchView')"
			@showInFolder="emit('showInFolder')"
			@lookalikes="emit('openLookalikes')"
			@compareWith="emit('compareWith', $event)"
			@toggleFullscreen="emit('toggleFullscreen')"
			@update:navigationShown="emit('update:navigationShown', $event)"
			@move="emit('move')"
			@download="emit('download')"
			@rotate="emit('rotate', $event)"
			@update:filmstripOpen="emit('update:filmstripOpen', $event)"
			@update:flagButtonsShown="emit('update:flagButtonsShown', $event)" />
	</header>
</template>

<style scoped src="./loupe/loupe-title-row.css" />

<style scoped>
/* Beside the edit's chips the name is shortened before the path or a button gives way. */
.loupe-title-row .loupe-title-row__name:has(+ .edit-chips) {
	flex-shrink: 1;
}
</style>
