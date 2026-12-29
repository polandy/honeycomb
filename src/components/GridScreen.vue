<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ToolbarDone, ToolbarFolders, ToolbarProgress, ToolbarSelection, ToolbarTasks, ToolbarView } from '../grid/grid-toolbar.ts'
import type { GridPlace } from '../grid/photo-grid-props.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ReductionPlan } from '../logic/series-reduction.ts'
import type { Series } from '../logic/series.ts'

import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import GridExportDialog from '../edit/GridExportDialog.vue'
import CullEmptyState from './CullEmptyState.vue'
import FilterBar from './FilterBar.vue'
import GridDoneBand from './GridDoneBand.vue'
import GridEndRow from './GridEndRow.vue'
import GridNotices from './GridNotices.vue'
import GridToolbar from './GridToolbar.vue'
import PhotoGrid from './PhotoGrid.vue'
import SaveState from './SaveState.vue'
import SearchBackChip from './SearchBackChip.vue'
import SearchField from './SearchField.vue'
import SearchResults from './SearchResults.vue'
import SearchStrip from './SearchStrip.vue'
import SelectionBar from './SelectionBar.vue'
import SeriesReduction from './SeriesReduction.vue'
import SimilarityStrip from './SimilarityStrip.vue'
import { useCullContext } from '../cull/cull-context.ts'
import { useGridExport } from '../edit/use-grid-export.ts'
import { useGridPaste } from '../edit/use-grid-paste.ts'
import { useBarOnScroll } from '../grid/bar-on-scroll.ts'
import { useGridFiltering } from '../grid/grid-filtering.ts'
import { useGridSubtree } from '../grid/grid-subtree.ts'
import { BROWSE_VIEW } from '../logic/browse-preset.ts'
import { COUNT_STATE, isPicked } from '../logic/decision.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { assertListedSeries, listedPicture } from '../logic/listing.ts'
import { landingTarget } from '../logic/loupe-pictures.ts'
import { flagCounts } from '../logic/picture-filter.ts'
import { positionFileId } from '../logic/resume-position.ts'
import { toggleGroup } from '../logic/selection.ts'
import { seriesOffer } from '../logic/series-menu.ts'
import { filesOffText, tailText } from '../search/search-text.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useMediaQuery } from '../shared/media-query.ts'

const { cull, selection, decide, clearFlags, reduceSeries, xmpExport, editSeries, deleting, moving, copying, downloading, resume, seriesCompare, tagEntry, headerShown, home, folderTree, sections, openLoupe, openSettings, loupe, toast, unsaved, saves, settings, updateSettings, imageUrl, loads, originalsProtected } = useCullContext()
const { folderSet, pictures, folders, grouped, view, progress, capped, filters, activeFilters, empty, sortOrder, filtersOpen, pickerOpen, groupByFolder, tileSize } = cull
const search = folderTree?.search
/** Whether search results take the grid's place, not a found folder (SEARCH-003). */
const searching = computed(() => search?.showing.value === true)
/** The view the mode labels name: search results are *Browse* (BROWSE-002.18). */
const modeView = computed(() => (searching.value ? BROWSE_VIEW : cull.pageView.value))
/** The selection mode the grid shows: the results' own while they show (GRID-003.21). */
const shownSelection = computed(() => (searching.value && search !== undefined ? search.selection : selection))
const selecting = computed(() => shownSelection.value.selecting.value)
const selected = computed(() => shownSelection.value.selected.value)
const pasting = useGridPaste({ selected: () => selected.value, writabilityOf: cull.writabilityOf, offers: () => !searching.value, note: cull.note })
const exporting = useGridExport({ selected: () => selected.value, listed: () => pictures.value, isSelecting: () => selection.selecting.value, writabilityOf: cull.writabilityOf, offers: () => !searching.value, say: toast })

/** The bar hides below the drawer breakpoint, where its row is dear (APP-006.7). */
const narrow = useMediaQuery('(max-width: 1023px)')
const barContent = useTemplateRef<HTMLElement>('barContent')
const bar = useBarOnScroll({
	barHeight: () => barContent.value?.offsetHeight ?? 0,
	enabled: () => narrow.value,
	pinned: () => selecting.value || search?.fieldOpen.value === true,
})

/** Dismisses the resume offer and lets the bar follow the scroll. */
function onGridScroll(top: number, max: number) {
	resume.dismiss()
	bar.scrolled(top, max)
}

/** Selection mode starts with the filter panel folded, so the grid keeps the room (GRID-003.19). */
watch(selecting, (on) => {
	if (on) {
		filtersOpen.value = false
	}
})
/** Whether the search still finds more, for the *← Results* chip's "…". */
const searchRunning = computed(() => search?.status.value.state === 'running')
/** The *Photos (n)* count of the photos shown, from the first photo found or while the run is active (SEARCH-003.1). */
const foundPhotos = computed(() => (search !== undefined && (searchRunning.value || search.pictures.value.length > 0) ? search.filtered.value.length : null))
const grid = useTemplateRef<InstanceType<typeof PhotoGrid>>('grid')
const searchField = useTemplateRef<InstanceType<typeof SearchField>>('searchField')
const searchResults = useTemplateRef<InstanceType<typeof SearchResults>>('searchResults')
/** Opens the loupe over the results at the photo. */
const openResult = (index: number) => search !== undefined && loupe.openResults(index, search.paged)

/** The grid's place when the search opened, given back when it closes (SEARCH-003.11). */
let placeBefore: GridPlace = null
watch(() => search?.open.value === true, (open) => {
	if (open) {
		placeBefore = grid.value?.place() ?? null
	}
}, { flush: 'pre' })
// Before the results grid unmounts, so the chip shows it where it was left; a found folder opens at its own start (SEARCH-003.9).
watch(() => search?.away.value, (away) => {
	if (away === true && search !== undefined) {
		search.place.value = grid.value?.place() ?? null
		placeBefore = null
	}
}, { flush: 'pre' })
watch(searching, (showing) => {
	const kept = showing ? search?.place.value ?? null : placeBefore
	if (!showing) {
		placeBefore = null
	}
	fireAndLog(nextTick().then(() => grid.value?.restorePlace(kept)), 'Could not give the grid its place back')
})

const common = computed(() => cull.common(selected.value))
const offer = computed(() => seriesOffer(selected.value, cull.seriesOf.value))
const movable = computed(() => (activeFilters.value > 0 ? view.value : pictures.value.filter((picture) => isPicked(cull.decisionOf(picture)))))
const subtree = useGridSubtree({ sections, sectioned: cull.sectioned, filters, listed: () => ({ flags: flagCounts(pictures.value, cull.decisionOf), ...progress.value, shown: view.value.length }) })
const filtering = useGridFiltering({ cull, results: () => (searching.value ? search ?? null : null), folderFlags: () => subtree.toolbar.value?.flags ?? flagCounts(pictures.value, cull.decisionOf) })

const toolbarFolders = computed<ToolbarFolders | null>(() => folderSet.value && { set: folderSet.value, count: folders.value, back: home.fromList.value, ...(folderTree === undefined ? {} : { tree: folderTree.shown.value }) })
const toolbarView = computed<ToolbarView>(() => ({ tileSize: tileSize.value, groupByFolder: groupByFolder.value, fileNames: settings.value.showFileNames, sortOrder: sortOrder.value, filtersOpen: filtersOpen.value, ...filtering.toolbar.value }))
const toolbarProgress = computed<ToolbarProgress>(() => filtering.progress.value ?? ({ ...(subtree.toolbar.value ?? { ...progress.value, shown: view.value.length < progress.value.total ? view.value.length : null, cut: capped.value !== null }), ...(cull.countState.value === COUNT_STATE.FINAL ? {} : { count: cull.countState.value }) }))
const toolbarDone = computed<ToolbarDone | null>(() => {
	const offer = home.done.offer.value
	return offer && { state: offer.state, undecided: offer.undecided, at: offer.row.done?.at ?? null }
})
const toolbarSelection = computed<ToolbarSelection>(() => ({ selecting: selecting.value, selected: selected.value.length }))
const toolbarTasks = computed<ToolbarTasks>(() => ({
	rejected: searching.value ? (search?.pictures.value ?? []).filter((picture) => cull.decisionOf(picture).flag === 'rejected').length : deleting.rejected.value.length,
	series: cull.series.value.length,
	reducible: cull.reductionPlan.value.reduced.length,
	rawRemovable: deleting.rawRemovable.value,
	clearable: cull.clearable.value,
	xmpToWrite: xmpExport.count.value,
	movable: movable.value.length,
	moveBlocked: moving.blockedReason.value,
	allMovable: pictures.value.length,
	resumeName: resume.resumeName.value,
	resumeOffered: resume.offered.value,
	originalsProtected,
	filesOff: searching.value ? filesOffText() : null,
}))
/** The plan the reduction dialog reviews, fixed when it opens; null while it is closed (SERIES-008.3). */
const reduction = shallowRef<ReductionPlan<Picture<ListingEntry>> | null>(null)
/** Takes the reviewed plan and closes the dialog (SERIES-008.5). */
function onReduce(plan: ReductionPlan<Picture<ListingEntry>>) {
	reduction.value = null
	reduceSeries(plan)
}
const offeredSeries = computed(() => new Set(cull.series.value.map((series) => series.key)))

/** A badge tap opens the compare on its series and lands the grid where it closes; in selection mode it selects the series instead (SERIES-002.13, SERIES-002.14). */
function onCompareSeries(series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>) {
	assertListedSeries(series)
	if (selecting.value) {
		const shown = series.members.filter((member) => view.value.includes(member))
		selection.select(toggleGroup(selection.selection.value, shown.map((member) => imageMember(member).fileId)))
		return
	}
	seriesCompare.startOn(series, listedPicture(picture), (landing) => {
		const at = view.value.indexOf(landingTarget(view.value, view.value, landing))
		if (at >= 0) {
			void grid.value?.reveal(at)
		}
	}, 'grid')
}

defineExpose({ grid })
</script>

<template>
	<template v-if="folderSet !== null && toolbarFolders !== null">
		<div v-if="headerShown" class="grid-screen__bar" :class="{ 'grid-screen__bar--hidden': bar.hidden.value }">
			<div class="grid-screen__bar-clip" :inert="bar.hidden.value">
				<div ref="barContent" class="grid-screen__bar-content">
					<GridToolbar
						:folders="toolbarFolders"
						:view="toolbarView"
						:progress="toolbarProgress"
						:selection="toolbarSelection"
						:tasks="toolbarTasks"
						:done="toolbarDone"
						:searching="search?.fieldOpen.value === true"
						:modeView="modeView"
						@changeFolders="pickerOpen = true"
						@home="home.back"
						@back="home.back"
						@toggleTree="folderTree?.toggle()"
						@openTree="folderTree?.openDrawer()"
						@update:tileSize="cull.setTileSize"
						@update:groupByFolder="groupByFolder = $event"
						@update:fileNames="updateSettings({ showFileNames: $event })"
						@update:flags="filtering.setFlags"
						@update:filtersOpen="filtersOpen = $event"
						@update:sortOrder="sortOrder = $event"
						@update:selecting="shownSelection.setSelecting"
						@selectAll="shownSelection.selectAll"
						@selectNone="shownSelection.selectNone"
						@reviewRejects="deleting.review"
						@compareSeries="seriesCompare.start"
						@compareTwo="seriesCompare.pair.openSelection(selected[0]!, selected[1]!)"
						@reduceSeries="reduction = cull.reductionPlan.value"
						@removeRaws="deleting.removeRaws"
						@clearFlags="clearFlags"
						@writeXmp="xmpExport.run"
						@move="moving.open(movable)"
						@moveAll="moving.open(pictures)"
						@resume="resume.resume"
						@openSettings="openSettings"
						@markDone="home.done.markDone"
						@reopen="home.done.reopen">
						<template #saveState>
							<SaveState :pending="saves.pending.value" :notSaved="saves.notSaved.value" />
						</template>
						<template v-if="search?.away.value" #back>
							<SearchBackChip :query="search.query.value" :running="searchRunning" @back="search.back" />
						</template>
						<template v-if="search !== undefined" #search>
							<SearchField
								ref="searchField"
								:text="search.text.value"
								:fieldOpen="search.fieldOpen.value"
								:focusAsked="search.focusAsked.value"
								@update:text="search.setText"
								@submit="search.submit"
								@escape="search.escape"
								@clear="search.clear"
								@openField="search.openField"
								@focused="search.fieldFocused"
								@down="searchResults?.focusFirst()" />
						</template>
					</GridToolbar>
				</div>
			</div>
		</div>
		<SearchStrip
			v-if="search !== undefined && headerShown && !search.away.value && (search.text.value !== '' || search.fieldOpen.value)"
			:scope="search.scope.value"
			:folder="search.folderName.value"
			:short="search.short.value"
			:status="search.status.value"
			:unreadable="search.unreadable.value"
			@update:scope="search.setScope"
			@stop="search.stop"
			@rest="search.rest"
			@retry="search.retry" />
		<FilterBar
			v-if="filtersOpen && headerShown"
			v-bind="filtering.bar.value"
			:known="cull.tags.known.value"
			:ratingsLoading="cull.sidecarsLoading.value"
			@update:filters="filtering.setFilters" />
		<GridDoneBand
			v-if="!searching"
			:offer="home.done.offer.value"
			:prompt="home.done.prompt.value"
			@markDone="home.done.markDone"
			@notYet="home.done.notYet"
			@openNext="home.done.openNext" />
		<GridNotices
			v-if="!searching"
			:pictures="view"
			:capped="capped"
			:hashesPaused="cull.hashesPaused.value"
			:subtreePhotos="subtree.photos.value" />
		<PhotoGrid
			v-if="searching && search !== undefined"
			ref="grid"
			class="grid-screen__grid"
			:pictures="search.filtered.value"
			:keepsPlace="search.filterChoice.activeFilters.value > 0"
			groupByFolder
			:fileNames="settings.showFileNames"
			:tileSize="tileSize"
			:selecting="selecting"
			:selection="search.selection.selection.value"
			:decisionOf="cull.decisionOf"
			:tagsOf="cull.tags.tagsOf"
			:readOnly="(picture) => cull.writabilityOf(picture) === 'readOnly'"
			:unsaved="unsaved"
			:imageUrl="imageUrl"
			:loads="loads"
			@update:tileSize="cull.setTileSize"
			@update:selecting="search.selection.setSelecting"
			@update:selection="search.selection.select"
			@scroll="bar.scrolled"
			@open="openResult">
			<template #start>
				<SearchResults
					ref="searchResults"
					:query="search.query.value"
					:folders="search.folders.value"
					:shown="search.shownFolders.value"
					:stale="search.stale.value"
					:empty="search.empty.value"
					:folderScope="search.scope.value === 'folder' ? search.folderName.value : null"
					:photos="foundPhotos"
					:filteredOut="filtering.filteredOut.value"
					@open="search.openFolder"
					@showAll="search.showAllFolders"
					@searchLibrary="search.searchLibrary"
					@clear="search.clear"
					@showAllFound="search.filterChoice.reset"
					@up="searchField?.focus()" />
			</template>
			<template v-if="!search.empty.value && (searchRunning || !filtering.filteredOut.value)" #end>
				<p class="grid-screen__search-tail search-tail">
					{{ tailText(search.status.value.state) }}
				</p>
			</template>
		</PhotoGrid>
		<PhotoGrid
			v-else-if="view.length > 0 || subtree.gridSections.value !== null"
			ref="grid"
			class="grid-screen__grid"
			:pictures="view"
			:folderSet="folderSet"
			:groupByFolder="grouped"
			:fileNames="settings.showFileNames"
			:tileSize="tileSize"
			:selecting="selecting"
			:selection="selection.selection.value"
			:decisionOf="cull.decisionOf"
			:tagsOf="cull.tags.tagsOf"
			:readOnly="(picture) => cull.writabilityOf(picture) === 'readOnly'"
			:trashMarkOf="deleting.markOf"
			:seriesOf="cull.seriesOf.value"
			:offeredSeries="offeredSeries"
			:openSeries="cull.openSeries.value"
			:busy="cull.seriesLoading.value"
			:unsaved="unsaved"
			:inFlight="moving.inFlight.value"
			:imageUrl="imageUrl"
			:loads="loads"
			:sections="subtree.gridSections.value"
			@update:tileSize="cull.setTileSize"
			@update:selecting="selection.setSelecting"
			@update:selection="selection.select"
			@open="openLoupe"
			@compareSeries="onCompareSeries"
			@scroll="onGridScroll"
			@near="sections?.near"
			@retrySection="sections?.retry"
			@focus="folderTree?.focus(positionFileId(listedPicture($event)))">
			<SimilarityStrip :progress="cull.hashProgress.value" />
			<template v-if="folderTree?.end.value && (folderTree.end.value.previous !== null || folderTree.end.value.next !== null || home.done.endOffer.value !== null)" #end>
				<GridEndRow
					:folder="folderTree.end.value.folder"
					:previous="folderTree.end.value.previous"
					:next="folderTree.end.value.next"
					:restDone="folderTree.end.value.restDone ?? false"
					:offer="home.done.endOffer.value"
					:busy="home.done.busy.value"
					@previous="folderTree.step(-1)"
					@next="folderTree.stepOpen()"
					@markDone="home.done.markDone"
					@markDoneNext="home.done.markDoneAndStep"
					@reopen="home.done.reopen" />
			</template>
		</PhotoGrid>
		<CullEmptyState
			v-else
			:reason="empty"
			:rejected="deleting.rejected.value.length"
			:originalsProtected="originalsProtected"
			@changeFolders="pickerOpen = true"
			@clearFilters="filters = cull.defaultFilters.value"
			@showAll="cull.setFlags(new Set())"
			@reviewRejects="deleting.review" />
		<SelectionBar
			v-if="selecting"
			:common="common"
			:selected="selected.length"
			:readOnly="selected.length > 0 && selected.every((picture) => cull.writabilityOf(picture) === 'readOnly')"
			:seriesOffer="offer"
			:moveBlocked="moving.blockedReason.value"
			:copyBlocked="copying.blocked.value"
			:deleteBlocked="moving.conflict(selected)"
			:originalsProtected="originalsProtected || searching"
			:pasteOffered="pasting.offered.value"
			:pasteBlocked="pasting.blocked.value"
			v-bind="exporting.bar.value"
			:downloadBusy="downloading.busy.value"
			:rawRemovable="deleting.rawRemovableOf(selected)"
			@decide="decide($event, selected)"
			@tag="tagEntry.open(selected)"
			@move="moving.open(selected)"
			@copy="copying.open(selected)"
			@download="fireAndLog(downloading.download(selected), 'The download failed')"
			@delete="deleting.summarise(selected)"
			@compare="seriesCompare.pair.openSelection(selected[0]!, selected[1]!)"
			@pasteSettings="pasting.start"
			@removeRaws="deleting.removeRawsOf(selected)"
			@series="editSeries($event, selected)" />
		<GridExportDialog :exporting="exporting" />
		<SeriesReduction
			v-if="reduction !== null"
			:plan="reduction"
			:imageUrl="imageUrl"
			:loads="loads"
			@confirm="onReduce"
			@cancel="reduction = null" />
	</template>
</template>

<style scoped>
.grid-screen__grid {
	flex: 1;
}

/* The bar's row folds away, so the grid gains it; the content slides up inside (APP-006.1). */
.grid-screen__bar {
	display: grid;
	grid-template-rows: 1fr;
	transition: grid-template-rows 150ms ease;
}

.grid-screen__bar--hidden {
	grid-template-rows: 0fr;
}

.grid-screen__bar-clip {
	min-height: 0;
	overflow: hidden;
}

.grid-screen__bar-content {
	transition: transform 150ms ease;
}

.grid-screen__bar--hidden .grid-screen__bar-content {
	transform: translateY(-100%);
}

@media (prefers-reduced-motion: reduce) {
	.grid-screen__bar,
	.grid-screen__bar-content {
		transition: none;
	}
}

.grid-screen__search-tail {
	margin: 0;
	padding: calc(3 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
	text-align: center;
}
</style>
