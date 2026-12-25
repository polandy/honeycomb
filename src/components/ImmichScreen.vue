<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Ref } from 'vue'
import type { ImmichCopy } from '../immich/immich-copy.ts'
import type { useImmichCull } from '../immich/immich-cull.ts'
import type { useImmichResume } from '../immich/immich-resume.ts'
import type { ImmichWrite } from '../immich/immich-write.ts'
import type { ContextTarget } from '../logic/context-line.ts'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Flag } from '../logic/decision.ts'
import type { ImmichSourceEntry } from '../logic/immich-asset.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Settings } from '../logic/settings.ts'
import type { ViewStateStore } from '../settings/view-state-flow.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { Toast } from '../shared/toast.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import ActionBar from './ActionBar.vue'
import AppIcon from './AppIcon.vue'
import DisclosurePanel from './DisclosurePanel.vue'
import FilterSheet from './FilterSheet.vue'
import ImmichCopyActions from './ImmichCopyActions.vue'
import ImmichCopyDialog from './ImmichCopyDialog.vue'
import ImmichCopyPanel from './ImmichCopyPanel.vue'
import ImmichFilterBar from './ImmichFilterBar.vue'
import ImmichRemoveConfirm from './ImmichRemoveConfirm.vue'
import ImmichSummaryRow from './ImmichSummaryRow.vue'
import ImmichToolbar from './ImmichToolbar.vue'
import ImmichWriteDialog from './ImmichWriteDialog.vue'
import PhotoGrid from './PhotoGrid.vue'
import PhotoLoupe from './PhotoLoupe.vue'
import { useBarOnScroll } from '../grid/bar-on-scroll.ts'
import { gridCoreHotkeys } from '../grid/grid-hotkeys.ts'
import { useSelectionMode } from '../grid/selection-mode.ts'
import { immichContext } from '../immich/immich-context-line.ts'
import { filterSummary } from '../immich/immich-filter-text.ts'
import { immichBadges } from '../immich/immich-pills-flow.ts'
import { pageFailedText } from '../immich/immich-text.ts'
import { closesOnScroll } from '../logic/filter-sheet.ts'
import { LOUPE_AHEAD, loupeCounter } from '../logic/immich-paging.ts'
import { keptIndex } from '../logic/loupe-pictures.ts'
import { DECISIONS_ONLY } from '../logic/opened-source.ts'
import { DEFAULT_TILE_SIZE } from '../logic/tile-size.ts'
import { toggleBrowserFullscreen } from '../shared/fullscreen.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The opened connection's cull. */
	cull: ReturnType<typeof useImmichCull>
	/** Saves where the loupe goes and opens it where a resume asks (IMMICH-003.14). */
	resume?: ReturnType<typeof useImmichResume> | undefined
	/** *Write to Immich* on the opened connection; without it the button is not shown (IMMICH-004.25). */
	write?: ImmichWrite | undefined
	/** The move to Nextcloud; without it the selection offers none (IMMICH-008.1). */
	copy?: ImmichCopy | undefined
	/** Opens a folder in Nextcloud Files; the Files app's page unless given. */
	openFolder?: ((path: string) => void) | undefined
	settings: Settings
	storage: BrowserStorage
	viewState: ViewStateStore
	tileSize?: number
	observeSize?: ObserveSize | undefined
	toggleFullscreen?: (element: HTMLElement) => void
	/** Whether the screen is below 900 px, where the filter is a bottom sheet (IMMICH-007.5); the window's width unless given. */
	narrow?: Readonly<Ref<boolean>> | undefined
	/** The open album's name for the loupe's context line; null for the library (LOUPE-001.41). */
	albumName?: string | null
}>(), { albumName: null, narrow: undefined, resume: undefined, write: undefined, copy: undefined, openFolder: undefined, tileSize: DEFAULT_TILE_SIZE, observeSize: undefined, toggleFullscreen: toggleBrowserFullscreen })

const emit = defineEmits<{
	'update:tileSize': [size: number]
	updateSettings: [patch: Partial<Settings>]
	toast: [toast: Toast]
	/** Goes back to the connection's library when the open album is gone (IMMICH-005.42). */
	leaveAlbum: []
}>()

/** Below this width the filter is a bottom sheet (IMMICH-007.5). */
const SHEET_QUERY = '(max-width: 899px)'
/** The summary row's height over the grid, in CSS pixels. */
const SUMMARY_HEIGHT = 44
/** The id *Filters* names in `aria-controls`; one Immich screen shows at a time. */
const FILTERS_ID = 'immich-filters'

const { list, counts, pictures, filters, choices, filtersChanged, activeFilters, connectionId, album, albumGone } = props.cull
const loupeIndex = ref<number | null>(null)
const narrow = props.narrow ?? useMediaQuery(SHEET_QUERY)
// The panel starts open from 900 px, the sheet closed below (IMMICH-007.4, IMMICH-007.5).
const filtersOpen = ref(!narrow.value)
const toolbar = useTemplateRef<InstanceType<typeof ImmichToolbar>>('toolbar')
const summary = computed(() => filterSummary(filters.value))
const summaryRow = useBarOnScroll({ barHeight: () => SUMMARY_HEIGHT, enabled: () => narrow.value, pinned: () => false })
// The grid's last scroll position, and where it was when the sheet opened.
let gridTop = 0
let sheetOpenedAt: number | null = null
const photoLoupe = useTemplateRef<InstanceType<typeof PhotoLoupe>>('photoLoupe')
const photoGrid = useTemplateRef<InstanceType<typeof PhotoGrid>>('photoGrid')
// A new listing ends selection mode, so a step never reaches assets no longer shown (IMMICH-003.28).
const selection = useSelectionMode(() => pictures.value, () => [filters.value, connectionId.value])
const { selecting, selected } = selection

watch(narrow, (now) => {
	filtersOpen.value = !now
})
watch(filters, () => {
	gridTop = 0
	sheetOpenedAt = sheetOpen() ? 0 : null
})

// The counts say 0, or the listing ended without an entry before they arrived (IMMICH-002.18).
const empty = computed(() => counts.value?.matching === 0 || (list.value.started && list.value.entries.length === 0 && list.value.nextCursor === null && list.value.next === 'idle'))
// An album that holds nothing says so, whatever the filters (IMMICH-005.33).
const emptyAlbum = computed(() => album.value !== null && counts.value?.total === 0)
// The filter bar's props, the same in the panel and in the sheet.
const filterBar = computed(() => ({ filters: filters.value, choices: choices.value, changed: filtersChanged.value, counts: counts.value }))
/** Where the loupe's photo comes from: the album, or the year and month of the time filter (LOUPE-001.41). */
const context = computed(() => immichContext(filters.value.time, album.value === null ? null : props.albumName ?? t('honeycomb', 'Album')))
const counter = computed(() => loupeIndex.value === null ? null : loupeCounter(list.value, loupeIndex.value, counts.value?.matching ?? list.value.entries.length))

// A newer page goes before the shown pictures, so the loupe follows its picture (IMMICH-002.34).
watch(pictures, (now, before) => {
	const shown = loupeIndex.value === null ? -1 : now.indexOf(before[loupeIndex.value]!)
	if (shown >= 0) {
		loupeIndex.value = shown
	}
})
watch(() => props.resume?.loupeAt.value, () => {
	const index = props.resume?.takeLoupeAt() ?? null
	if (index !== null) {
		openLoupe(index)
	}
})

/** The selected assets with their decisions and whether their copy is in Nextcloud, for the move to Nextcloud (IMMICH-008.1, IMMICH-009.18). */
const selectedAssets = computed(() => selected.value.flatMap((picture) => {
	const entry = picture.rendered
	return entry !== null && isImmichEntry(entry) ? [{ assetId: entry.asset.assetId, name: entry.asset.name, decision: props.cull.decisionOf(picture), inNextcloud: props.copy?.inNextcloud(entry.asset) ?? false }] : []
}))

/** Opens a folder of the user's files in Nextcloud Files. */
function openInFiles(path: string) {
	window.location.assign(generateUrl('/apps/files/?dir={dir}', { dir: path }))
}

/** Whether the picture's copy is in Nextcloud and it is still in Immich (IMMICH-009.17). */
function inNextcloudOf(picture: Picture<SourceEntry>): boolean {
	const entry = picture.rendered
	return props.copy !== undefined && entry !== null && isImmichEntry(entry) && props.copy.inNextcloud(entry.asset)
}

/** Whether the grid's entry is an Immich asset. */
function isImmichEntry(entry: SourceEntry): entry is ImmichSourceEntry {
	return 'asset' in entry
}

/** Whether the bottom sheet shows. */
function sheetOpen(): boolean {
	return narrow.value && filtersOpen.value
}

/** Opens or closes the panel or the sheet; a sheet remembers where the grid was when it opened. */
function setFiltersOpen(open: boolean) {
	filtersOpen.value = open
	sheetOpenedAt = sheetOpen() ? gridTop : null
}

/** Closes the sheet and puts the focus back on *Filters* (IMMICH-007.5). */
function closeSheet() {
	setFiltersOpen(false)
	toolbar.value?.focusFilters()
}

/** Follows the grid's scrolling: the summary row slides, and the sheet closes after 24 px (IMMICH-007.5, IMMICH-007.6). */
function onGridScroll(top: number, max: number) {
	gridTop = top
	summaryRow.scrolled(top, max)
	if (sheetOpenedAt !== null && closesOnScroll(sheetOpenedAt, top)) {
		closeSheet()
	}
}

/** Asks the newer photos, or the failed newer page again (IMMICH-002.34). */
function showNewer() {
	if (list.value.previous === 'failed') {
		props.cull.retry()
	} else {
		props.cull.loadPrevious(0)
	}
}

/** Shows the pictures with the chosen flags, from the listing's start (IMMICH-002.11). */
function setFlags(flags: ReadonlySet<Flag>) {
	props.cull.setFilters({ ...filters.value, flags })
}

/** A segment of the context line: the grid, the year, the whole library or, from an album, the library (LOUPE-001.41). */
async function openContext(to: ContextTarget) {
	await closeLoupe()
	if (to.kind === 'library' && album.value !== null) {
		emit('leaveAlbum')
	} else if (to.kind === 'library' || to.kind === 'year') {
		props.cull.setFilters({ ...filters.value, time: to.kind === 'year' ? { kind: 'year', year: to.year } : { kind: 'all' } })
	}
}

/** Moves the loupe, loads a page as it nears either loaded end and keeps its asset as the position (IMMICH-002.9, IMMICH-003.14). */
function page(index: number) {
	loupeIndex.value = index
	props.cull.loadNext(index, LOUPE_AHEAD)
	props.cull.loadPrevious(index)
	props.resume?.track(index)
}

/** Opens the loupe and holds the grid's pictures while it shows, so a decision moves no picture (IMMICH-002.28). */
function openLoupe(index: number) {
	props.cull.hold(true)
	page(index)
}

/** Closes the loupe, lets the grid drop the pictures the filters refuse now and shows the tile it was on, or the next one left. */
async function closeLoupe() {
	const before = pictures.value
	const index = loupeIndex.value!
	loupeIndex.value = null
	props.cull.hold(false)
	await nextTick()
	await photoGrid.value?.reveal(Math.max(0, keptIndex(before, pictures.value, index)))
}

/** Decides the picture the loupe shows. */
function decideShown(intent: DecisionIntent, picture: Picture<SourceEntry>) {
	props.cull.decide(intent, [picture])
}

// The folder grid's keys, without the toolbar and filter bar this screen does not have (IMMICH-003.25).
const coreKeys = gridCoreHotkeys({ grid: () => photoGrid.value, view: () => pictures.value, selection, common: props.cull.common, decide: props.cull.decide, openLoupe, toggleFullscreen: () => props.toggleFullscreen(document.documentElement) })
const gridKeys: HotkeyHandlers = {
	...coreKeys,
	'file-names': () => emit('updateSettings', { showFileNames: !props.settings.showFileNames }),
	// Esc closes the open sheet first, wherever the focus is (IMMICH-007.5).
	close: () => sheetOpen() ? (closeSheet(), true) : coreKeys.close?.(),
}

defineExpose({
	loupe: photoLoupe,
	/** The keys of the loupe while it shows, else the grid's. */
	hotkeys: (): HotkeyHandlers => loupeIndex.value === null ? gridKeys : photoLoupe.value?.hotkeys ?? {},
})
</script>

<template>
	<div class="immich-screen">
		<ImmichToolbar
			ref="toolbar"
			:filtersOpen="filtersOpen"
			:filtersId="FILTERS_ID"
			:flags="filters.flags"
			:counts="counts"
			:activeFilters="activeFilters"
			:selecting="selecting"
			:selected="selected.length"
			:write="props.write"
			@update:flags="setFlags"
			@update:selecting="selection.setSelecting"
			@selectAll="selection.selectAll"
			@selectNone="selection.selectNone"
			@update:filtersOpen="setFiltersOpen" />
		<DisclosurePanel v-if="!narrow" :id="FILTERS_ID" :open="filtersOpen">
			<ImmichFilterBar v-bind="filterBar" @update:filters="props.cull.setFilters" @clear="props.cull.clearFilters" />
		</DisclosurePanel>
		<div class="immich-screen__body" :class="{ 'immich-screen__body--summary': narrow }">
			<ImmichSummaryRow
				v-if="narrow"
				:summary="summary"
				:count="counts?.matching ?? null"
				:away="summaryRow.hidden.value"
				:controls="FILTERS_ID"
				:expanded="filtersOpen"
				@open="setFiltersOpen(true)" />
			<NcEmptyContent
				v-if="empty"
				class="immich-screen__empty"
				:name="emptyAlbum ? t('honeycomb', 'This album has no photos yet.') : t('honeycomb', 'No photos match. Change the time, device or flag filter.')">
				<template #icon>
					<AppIcon name="server" />
				</template>
				<template v-if="filtersChanged && !emptyAlbum" #action>
					<NcButton v-bind="tip(t('honeycomb', 'Clear filters'))" @click="props.cull.clearFilters">
						{{ t('honeycomb', 'Clear filters') }}
					</NcButton>
				</template>
			</NcEmptyContent>
			<template v-else>
				<div v-if="list.previousCursor !== null" class="immich-screen__footer immich-screen__newer">
					<NcButton v-bind="blockedTip(t('honeycomb', 'Show newer photos'), list.previous === 'loading' ? t('honeycomb', 'Still loading') : null)" @click="showNewer">
						{{ t('honeycomb', 'Show newer photos') }}
					</NcButton>
				</div>
				<PhotoGrid
					v-if="pictures.length > 0"
					ref="photoGrid"
					class="immich-screen__grid"
					:pictures="pictures"
					:groupByFolder="true"
					:fileNames="props.settings.showFileNames"
					:tileSize="props.tileSize"
					:decisionOf="props.cull.decisionOf"
					:badgesOf="(picture) => immichBadges(picture, props.cull.pendingOf(picture), inNextcloudOf(picture))"
					:imageUrl="props.cull.imageUrl"
					:selecting="selecting"
					:selection="selection.selection.value"
					v-bind="props.observeSize === undefined ? {} : { observeSize: props.observeSize }"
					@update:tileSize="emit('update:tileSize', $event)"
					@update:selecting="selection.setSelecting"
					@update:selection="selection.select"
					@open="openLoupe"
					@shown="props.cull.loadNext($event, 1)"
					@scroll="onGridScroll">
					<template v-if="narrow" #start>
						<div class="immich-screen__summary-room" />
					</template>
				</PhotoGrid>
				<div v-if="list.next !== 'idle'" class="immich-screen__footer">
					<template v-if="list.next === 'failed' && albumGone">
						<span>{{ t('honeycomb', 'This album no longer exists in Immich.') }}</span>
						<NcButton v-bind="tip(t('honeycomb', 'Back to the source list'))" @click="emit('leaveAlbum')">
							{{ t('honeycomb', 'Back to the source list') }}
						</NcButton>
					</template>
					<template v-else-if="list.next === 'failed'">
						<span>{{ pageFailedText(list.failure) }}</span>
						<NcButton v-bind="tip(t('honeycomb', 'Try again'))" @click="props.cull.retry">
							{{ t('honeycomb', 'Try again') }}
						</NcButton>
					</template>
					<span v-else>{{ t('honeycomb', 'Loading photos…') }}</span>
				</div>
			</template>
		</div>
		<ActionBar
			v-if="selecting"
			:common="props.cull.common(selected)"
			:disabled="selected.length === 0"
			:keepRaw="false"
			:tags="false"
			@decide="props.cull.decide($event, selected)">
			<ImmichCopyActions
				v-if="props.copy !== undefined && connectionId !== null"
				:copy="props.copy"
				:connectionId="connectionId"
				:assets="selectedAssets"
				:albumName="album === null ? null : props.albumName" />
		</ActionBar>
		<FilterSheet
			v-if="narrow"
			:id="FILTERS_ID"
			:open="filtersOpen"
			:count="counts === null ? '' : n('honeycomb', '{count} photo', '{count} photos', counts.matching, { count: formatNumber(counts.matching) })"
			@close="closeSheet">
			<ImmichFilterBar v-bind="filterBar" @update:filters="props.cull.setFilters" @clear="props.cull.clearFilters" />
		</FilterSheet>
		<ImmichWriteDialog v-if="props.write !== undefined" :write="props.write" />
		<ImmichCopyDialog v-if="props.copy !== undefined" :flow="props.copy.flow" />
		<ImmichRemoveConfirm v-if="props.copy !== undefined" :confirm="props.copy.confirm" />
		<ImmichCopyPanel
			v-if="props.copy !== undefined"
			class="immich-screen__copy-panel"
			:job="props.copy.job"
			:removeAllowed="props.copy.confirm.allowed"
			:remove="props.copy.removeVerified"
			:openFolder="props.openFolder ?? openInFiles" />
		<Teleport to="body">
			<PhotoLoupe
				v-if="loupeIndex !== null && pictures.length > loupeIndex"
				ref="photoLoupe"
				:index="loupeIndex"
				:pictures="pictures"
				:capabilities="DECISIONS_ONLY"
				:fileKinds="false"
				:counter="counter"
				:decisionOf="props.cull.decisionOf"
				:writeStateOf="props.cull.writeStateOf"
				:storage="props.storage"
				:viewState="props.viewState"
				:settings="props.settings"
				:imageUrl="props.cull.imageUrl"
				:context="context"
				@update:index="page"
				@openContext="openContext"
				@updateSettings="emit('updateSettings', $event)"
				@decide="decideShown"
				@toast="emit('toast', $event)"
				@close="closeLoupe" />
		</Teleport>
	</div>
</template>

<style scoped>
.immich-screen {
	container: immich-screen / inline-size;
	position: relative;
	/* The closed sheet waits below the screen and must not make the page scroll. */
	overflow: clip;
	display: flex;
	flex-direction: column;
	height: 100%;
}

.immich-screen__body {
	position: relative;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

/* The summary row lies over the grid; what heads the body keeps clear of it. */
.immich-screen__body--summary > :is(.immich-screen__newer, .immich-screen__empty) {
	margin-top: 44px;
}

.immich-screen__summary-room {
	height: 44px;
}

.immich-screen__grid {
	flex: 1;
}

.immich-screen__footer {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}
</style>
