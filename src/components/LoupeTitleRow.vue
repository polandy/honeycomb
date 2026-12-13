<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeCounter } from '../logic/immich-paging.ts'
import type { TurnDirection } from '../logic/orientation.ts'
import type { FileKind } from '../logic/pair-badge.ts'

import { computed, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import FileKindChip from './FileKindChip.vue'
import LoupeMoreMenu from './LoupeMoreMenu.vue'
import SeriesHint from './SeriesHint.vue'
import { useFullscreenState } from '../shared/fullscreen.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	name: string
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
	/** Whether a download is being prepared. */
	downloadBusy?: boolean
	/** The zoom in percent of the full image, null when fitted. */
	zoom: number | null
	infoOpen: boolean
	filmstripOpen: boolean
	/** Whether Nextcloud's header shows above the loupe. */
	navigationShown: boolean
	flagButtonsShown: boolean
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
	/** Over the search results: the shown photo's folder, and whether the run still finds more (SEARCH-003.6); null elsewhere. */
	results?: { folder: string, running: boolean } | null
	/** How many photos of the open folder set are rejected and picked, shown after the position in Cull; null elsewhere (LOUPE-001.40). */
	flags?: { rejected: number, picked: number } | null
	/** The names of the series' other photos, for *Compare with* in More (SERIES-010.13). */
	compareWith?: readonly string[]
}>(), { compareWith: () => [], counter: null, movable: true, downloadable: true, rotatable: false, downloadBusy: false, series: null, seriesHint: false, unsaved: false, embeddedPreview: false, kind: null, results: null, flags: null })

const emit = defineEmits<{
	close: []
	showInFolder: []
	compareSeries: []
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

/** Where the header folds its buttons into More; the series chip drops its word at the same width. */
const PHONE_QUERY = '(max-width: 520px)'

const fullscreen = useFullscreenState()
/** A phone folds fullscreen and the Nextcloud navigation into the More menu, so the row stays one line (LOUPE-001.35). */
const folded = useMediaQuery(PHONE_QUERY)
const countText = computed(() => {
	if (props.results !== null) {
		const place = { position: formatNumber(props.index + 1), count: formatNumber(props.count) }
		return props.results.running
			? t('honeycomb', '{position} / {count} found so far', place, undefined, PLAIN_TEXT)
			: t('honeycomb', '{position} / {count} results', place, undefined, PLAIN_TEXT)
	}
	if (props.counter === null) {
		return t('honeycomb', '{position} of {count}', { position: formatNumber(props.index + 1), count: formatNumber(props.count) }, undefined, PLAIN_TEXT)
	}
	const { position, total } = props.counter
	return position === null
		? n('honeycomb', '{count} photo', '{count} photos', total, { count: formatNumber(total) }, PLAIN_TEXT)
		: t('honeycomb', '{position} / {count}', { position: formatNumber(position), count: formatNumber(total) }, undefined, PLAIN_TEXT)
})
const flagsText = computed(() => props.flags === null || props.results !== null || props.counter !== null
	? null
	: t('honeycomb', '{rejected} rejected · {picked} picked', { rejected: formatNumber(props.flags.rejected), picked: formatNumber(props.flags.picked) }, undefined, PLAIN_TEXT))
const closeLabel = computed(() => (props.results === null ? t('honeycomb', 'Close loupe') : t('honeycomb', 'Back to the results')))
const row = useTemplateRef<HTMLElement>('row')
const chip = useTemplateRef<HTMLButtonElement>('chip')

/** The mark that stands for a series, as on the filmstrip's frame tab. */
const SERIES_MARK = '⧉'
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
		<div v-if="props.results !== null" class="loupe-title-row__titles">
			<h2 class="loupe-title-row__name">
				{{ props.name }}
			</h2>
			<span class="loupe-title-row__folder">{{ props.results.folder }}</span>
		</div>
		<h2 v-else class="loupe-title-row__name">
			{{ props.name }}
		</h2>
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
		<span v-if="props.embeddedPreview && props.zoom !== null" class="loupe-title-row__embedded">{{ t('honeycomb', 'Embedded preview') }}</span>
		<span class="loupe-title-row__place">
			<span class="loupe-title-row__count">{{ countText }}</span>
			<span v-if="flagsText !== null" class="loupe-title-row__flags">{{ flagsText }}</span>
		</span>
		<slot name="saveState" />
		<NcButton v-if="props.results !== null" variant="secondary" @click="emit('showInFolder')">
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
		<NcButton
			v-if="fullscreen.available && !folded"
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
			:fullscreen="folded && fullscreen.available ? fullscreen.active.value : null"
			:navigationShown="folded ? props.navigationShown : null"
			:compareWith="props.compareWith"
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

<style scoped>
/* A honey outline, never filled: a fill marks a pressed state (LOUPE-001.25). */
.loupe-title-row__series {
	flex-shrink: 0;
	min-height: 44px;
	margin: 0;
	padding: 0 12px;
	border: 2px solid var(--color-primary-element);
	border-radius: 22px;
	background: transparent;
	color: var(--color-primary-element);
	font-weight: bold;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
	cursor: pointer;
}

@media (pointer: fine) {
	.loupe-title-row__series {
		min-height: 34px;
	}
}

.loupe-title-row__series-anchor {
	position: relative;
	display: flex;
	flex-shrink: 0;
}

/* A honey pulse, run twice, calls the eye to the chip the first-series hint explains (LOUPE-001.26). */
.loupe-title-row__series--pulse {
	animation: loupe-title-row-pulse 1.2s ease-out 2;
}

@keyframes loupe-title-row-pulse {
	from {
		box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary-element) 80%, transparent);
	}

	to {
		box-shadow: 0 0 0 14px transparent;
	}
}

@media (prefers-reduced-motion: reduce) {
	.loupe-title-row__series--pulse {
		animation: none;
	}
}

/* A phone shows the mark and the numbers only, either way round. */
@media (max-width: 520px), (max-height: 520px) {
	.loupe-title-row__series-word {
		display: none;
	}
}

.loupe-title-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline);
	padding: var(--default-grid-baseline);
}

.loupe-title-row__name {
	flex: 1 1 8em;
	min-width: 6em;
	margin: 0;
	overflow: hidden;
	font-size: inherit;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* The chip keeps its fixed width; the name gives way first. A light ring sets its dark slot off the dark loupe. */
.loupe-title-row__kind {
	flex-shrink: 0;
	box-shadow: 0 0 0 1px var(--file-kind-paper);
}

/* A phone: the name takes what the buttons leave, so the row stays one line (LOUPE-001.35). */
@media (max-width: 520px) {
	.loupe-title-row {
		flex-wrap: nowrap;
	}

	.loupe-title-row__name {
		flex-basis: 0;
		min-width: 3em;
	}

	.loupe-title-row .loupe-title-row__embedded {
		flex-shrink: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}

.loupe-title-row__unsaved {
	flex-shrink: 0;
	width: 10px;
	height: 10px;
	border: 2px solid var(--color-main-text);
	border-radius: 50%;
}

.loupe-title-row__embedded {
	flex-shrink: 0;
	color: var(--color-text-maxcontrast);
}

/* Over the results the name and the folder line share the name's place. */
.loupe-title-row__titles {
	display: flex;
	flex: 1 1 8em;
	flex-direction: column;
	min-width: 6em;
}

.loupe-title-row__titles .loupe-title-row__name {
	flex: none;
	min-width: 0;
}

.loupe-title-row__folder {
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small, 0.875em);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.loupe-title-row__place {
	display: flex;
	flex-shrink: 0;
	flex-wrap: wrap;
	gap: 0 calc(var(--default-grid-baseline) * 3);
	justify-content: flex-end;
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

/* A phone stacks the flags under the position, so the name keeps its room (LOUPE-001.40). */
@media (max-width: 520px) {
	.loupe-title-row__place {
		flex-direction: column;
		flex-shrink: 4;
		flex-wrap: nowrap;
		align-items: flex-end;
		min-width: 3.5em;
		line-height: 1.2;
	}

	.loupe-title-row__flags {
		max-width: 100%;
		overflow: hidden;
		font-size: var(--font-size-small, 0.875em);
		text-overflow: ellipsis;
	}
}
</style>
