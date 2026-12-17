<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Figures } from '../folders/folders-text.ts'
import type { FolderList } from '../folders/folders.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { FolderFilter, FolderSort, SortDirection } from '../logic/folder-list.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { AlbumsDoneTally } from '../logic/immich-albums.ts'
import type { LevelScrolls } from '../logic/level-scroll.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { ObserveNear } from '../shared/observe-near.ts'
import type { LibraryRawsFlow } from '../trash/library-raws-flow.ts'
import type { LibraryRejectsFlow, RejectsPlace, RejectsStart } from '../trash/library-rejects-flow.ts'

import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ContinueCard from './ContinueCard.vue'
import FolderLevelHeader from './FolderLevelHeader.vue'
import FolderLevelList from './FolderLevelList.vue'
import FolderListFilters from './FolderListFilters.vue'
import FolderListRow from './FolderListRow.vue'
import FolderMenu from './FolderMenu.vue'
import FolderSortHeader from './FolderSortHeader.vue'
import FolderSplitLegend from './FolderSplitLegend.vue'
import FoldersProgress from './FoldersProgress.vue'
import FoldersUpdating from './FoldersUpdating.vue'
import FoldersWithoutPhotos from './FoldersWithoutPhotos.vue'
import LibraryRawsDialog from './LibraryRawsDialog.vue'
import LibraryRejectsDialog from './LibraryRejectsDialog.vue'
import RawsCardLine from './RawsCardLine.vue'
import RejectsCardLine from './RejectsCardLine.vue'
import { hiddenDoneText, listedText, unsettledText, yearHeadingText } from '../folders/folders-text.ts'
import { useRowWindow } from '../folders/row-window-flow.ts'
import { HIDE_HEADER_QUERY, useHeaderHide } from '../folders/use-header-hide.ts'
import { buildHierarchy, startLevel, subtreeRows } from '../logic/folder-hierarchy.ts'
import { allRows, cullSet, flatRows, hideDoneRows, levelBytes, ownRow, parentBelow, shownLevel } from '../logic/folder-level.ts'
import { buildFolderList, filterCounts, filterWhileKept, hiddenLine, hideDoneToggle, listTotals } from '../logic/folder-list.ts'
import { folderProgress } from '../logic/folder-progress.ts'
import { folderName, leadFolder } from '../logic/folder-row.ts'
import { openLevelScroll } from '../logic/level-scroll.ts'
import { canRemoveRaws } from '../logic/library-raws.ts'
import { rejectsInRows } from '../logic/library-rejects.ts'
import { listingSize, windowListing } from '../logic/row-window.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { observeNearEnd } from '../shared/observe-near.ts'

const props = withDefaults(defineProps<{
	folders: FolderList
	roots: readonly string[]
	/** The current time in Unix seconds; it sets the month of the progress card. */
	now: () => number
	/** The row whose done status changed last; its *More* takes the focus (FOLDERS-008.3). */
	focusRow?: { fileId: number } | null
	/** Whether a row covers its whole subtree (FOLDERS-009.5). */
	includeSubfolders: boolean
	/** Whether an admin protects the originals, which hides *Move folder…* (MOVE-004.31). */
	originalsProtected?: boolean
	/** The position of the folder set culled last, null for none (FOLDERS-007.26). */
	last?: ResumePosition | null
	/** Reports the end of the shown rows coming near, to add more (FOLDERS-007.30). */
	observeNear?: ObserveNear
	/** Whether *All* hides the done rows, as saved per user (FOLDERS-002.17). */
	hideDone?: boolean
	/** The flow of *Delete rejected…*; none hides the entries (DELETE-005). */
	rejects?: LibraryRejectsFlow | null
	/** The flow of *RAWs…* and *Remove RAWs…*; none hides them (DELETE-006). */
	raws?: LibraryRawsFlow | null
	/** The folders whose *Mark done* write runs (FOLDERS-008.23). */
	marking?: ReadonlySet<number>
	/** The Immich albums done, counted outside the folder share (IMMICH-005.19). */
	albumsDone?: AlbumsDoneTally | null
}>(), { focusRow: null, originalsProtected: false, last: null, observeNear: observeNearEnd, hideDone: false, rejects: null, raws: null, marking: () => new Set(), albumsDone: null })

const emit = defineEmits<{
	/** Cull one folder, with its subfolders or without (FOLDERS-007.13). */
	cull: [set: FolderSet]
	/** Mark the folder done, or reopen it, or each folder of a subtree, without a dialog (FOLDERS-008). */
	markDone: [row: FolderRow]
	reopen: [row: FolderRow]
	markAllDone: [node: FolderNode]
	reopenAll: [node: FolderNode]
	/** Cull a done folder's new photos (FOLDERS-008.7). */
	cullNew: [set: FolderSet]
	/** Move the folder without its subfolders through its grid (MOVE-005.12). */
	moveFolder: [set: FolderSet]
	/** Show the folder without its subfolders in the Browse view (FOLDERS-007.32). */
	browse: [set: FolderSet]
	/** Continue the folder set culled last at its first undecided photo (FOLDERS-007.26). */
	continue: []
	'update:includeSubfolders': [on: boolean]
	'update:hideDone': [on: boolean]
}>()

/** The level the user opened, null for the start. */
const chosen = ref<string | null>(null)
const filter = ref<FolderFilter>('all')
const sort = ref<FolderSort>('suggested')
const direction = ref<SortDirection>('ascending')
const menuRow = ref<FolderRow | null>(null)
const scroller = useTemplateRef<HTMLElement>('scroller')
const headerHidden = useHeaderHide(scroller, useMediaQuery(HIDE_HEADER_QUERY), '.folder-level-header')

const rows = computed(() => props.folders.rows.value)
const tree = computed(() => buildHierarchy(props.roots, rows.value))
const level = computed(() => shownLevel(tree.value, chosen.value))
/** Whether the shown level is the one *Folders* opens on (FOLDERS-007.26). */
const atStart = computed(() => level.value === null || level.value.path === startLevel(tree.value))
const flat = computed(() => flatRows(tree.value, level.value).filter((each) => props.roots.includes(each.root)))
const listing = computed(() => buildFolderList(flat.value, { roots: level.value === null ? props.roots : [level.value.root], root: null, filter: filter.value, sort: sort.value, direction: direction.value }))
const toggle = computed(() => hideDoneToggle(filter.value, props.hideDone))
/** The rows of *All* left by *Hide done* (FOLDERS-002.14). */
const allShown = computed(() => hideDoneRows(allRows(tree.value, level.value), ownRow(level.value), props.includeSubfolders, toggle.value.on))
const entries = computed(() => allShown.value.entries)
const own = computed(() => allShown.value.own)
const hidden = computed(() => (filter.value === 'all' ? hiddenLine(allShown.value.hidden, entries.value.length + (own.value === null ? 0 : 1)) : 'none'))
const empty = computed(() => (filter.value === 'all'
	? entries.value.length === 0 && own.value === null
	: listing.value.sections.every((section) => section.groups.every((group) => group.rows.length === 0))))
const counts = computed(() => filterCounts(flat.value))
/** The root of the shown level for the progress card; null for the whole library, also of one root. */
const root = computed(() => (tree.value.length > 1 ? level.value?.root ?? null : null))
const library = computed(() => folderProgress(rows.value, props.roots, new Date(props.now() * 1000), props.folders.withoutPhotos.value))
const progress = computed(() => (root.value === null ? library.value.total : library.value.perRoot.find((each) => each.root === root.value)!.progress))
/** One bar per root only for the whole library of several roots (FOLDERS-007.9). */
const perRoot = computed(() => (root.value === null && props.roots.length > 1 ? library.value.perRoot : []))
/** Totals are final once the rows are read and no scan runs; a failed or running read shows none. */
const figures = computed<Figures>(() => (props.folders.state.value !== 'ready' ? 'unavailable' : props.folders.updating.value !== null ? 'counting' : 'final'))
/** The folder of the list with the one filled button (FOLDERS-007.24). */
const listed = computed(() => listing.value.sections.flatMap((section) => section.groups.flatMap((group) => group.rows)))
const lead = computed(() => leadFolder(listed.value))
/** The listed folders, their size and the largest one, for the title row and the size bars (FOLDERS-002.13). */
const totals = computed(() => listTotals(filter.value === 'all'
	? levelBytes(entries.value, own.value, props.includeSubfolders)
	: listed.value.map((each) => each.bytes)))
const levelList = useTemplateRef<InstanceType<typeof FolderLevelList>>('levelList')
const sentinel = useTemplateRef<HTMLElement>('sentinel')
const rowWindow = useRowWindow(
	() => (filter.value === 'all' ? entries.value.length : listingSize(listing.value)),
	() => [filter.value, sort.value, direction.value, level.value?.path],
	sentinel,
	scroller,
	props.observeNear,
)
const shownListing = computed(() => windowListing(listing.value, rowWindow.shown.value))

/** The list stays mounted under a cull; its scroll comes back with it (FOLDERS-007.14). */
let scrollTop = 0
watch(() => props.folders.shown.value, async (shown) => {
	if (!shown) {
		scrollTop = scroller.value?.scrollTop ?? 0
		return
	}
	await nextTick()
	if (scroller.value !== null) {
		scroller.value.scrollTop = scrollTop
	}
})

/** The shown rows by file id, to focus one. */
const rowRefs = new Map<number, { focus(): void }>()

/** Keeps the row's instance while it shows. */
function rowRef(fileId: number) {
	return (shown: unknown) => (shown === null ? rowRefs.delete(fileId) : rowRefs.set(fileId, shown as { focus(): void }))
}

/** Focuses the changed row's *More*, or the list when the filter hides the row now. */
watch(() => props.focusRow, async (target) => {
	if (target === null || target === undefined) {
		return
	}
	await nextTick()
	const shown = rowRefs.get(target.fileId)
	if (shown !== undefined) {
		shown.focus()
	} else if (levelList.value?.focus(target.fileId) !== true) {
		scroller.value?.focus()
	}
})

/** Closes the menu and asks for the row's done change. */
function change(event: 'markDone' | 'reopen', row: FolderRow) {
	menuRow.value = null
	if (event === 'markDone') {
		emit('markDone', row)
	} else {
		emit('reopen', row)
	}
}

/** The levels left on the way down, for the way back (FOLDERS-009.32). */
let levelScrolls: LevelScrolls = new Map()

/** Shows the level at the path, or the *Library* for null, on *All*; it opens at its top, a level above at the scroll it was left at (FOLDERS-009.22, .32). */
async function open(path: string | null) {
	const opened = openLevelScroll(levelScrolls, level.value?.path ?? null, { top: scroller.value?.scrollTop ?? 0, shown: rowWindow.shown.value }, path)
	levelScrolls = opened.saved
	chosen.value = path
	filter.value = 'all'
	await nextTick()
	rowWindow.shown.value = Math.max(rowWindow.shown.value, opened.restore?.shown ?? 0)
	await nextTick()
	if (scroller.value !== null) {
		scroller.value.scrollTop = opened.restore?.top ?? 0
	}
}

/** Culls the shown level with the switch's scope (FOLDERS-009.27). */
function cullLevel() {
	if (level.value !== null) {
		emit('cull', cullSet(level.value, props.includeSubfolders))
	}
}

/** The rows of the shown level with their subfolders, for its rejects (DELETE-005.1). */
const levelRejectRows = computed(() => (level.value === null ? tree.value.flatMap(subtreeRows) : subtreeRows(level.value)))

/** Where a clean-up opens: the folder, else the shown level, else the library (DELETE-005.1, DELETE-006.1). */
function startAt(folder: RejectsPlace | null): RejectsStart {
	const shown = level.value === null ? null : { path: level.value.path, name: level.value.name }
	const scope = folder !== null ? 'folder' : shown !== null ? 'level' : 'library'
	return { scope, folder, level: shown, roots: props.roots, ...(folder === null ? { estimate: rejectsInRows(levelRejectRows.value) } : {}) }
}

/** Opens *Delete rejected…* for the folder, or for the shown level (DELETE-005.1, .2). */
function deleteRejects(folder: RejectsPlace | null) {
	menuRow.value = null
	fireAndLog(props.rejects?.start(startAt(folder)) ?? Promise.resolve(), 'Could not open Delete rejected')
}

/** Whether *RAWs to decide* and its actions show: a flow and no protected originals (FOLDERS-007.34, DELETE-006.3). */
const rawsShown = computed(() => props.raws !== null && !props.originalsProtected)
watch(counts, (now) => {
	filter.value = filterWhileKept(filter.value, now)
})

/** Opens the review of the row's RAWs, or *Remove RAWs…* for the shown rows (DELETE-006.1, .8). */
function removeRaws(row: FolderRow | null) {
	fireAndLog(props.raws?.start(startAt(row === null ? null : { path: row.path, name: folderName(row) })) ?? Promise.resolve(), 'Could not open Remove RAWs')
}

/** Close the menu and open the folder in the grid. */
function cull(row: FolderRow, subfolders: boolean) {
	menuRow.value = null
	emit('cull', { paths: [row.path], subfolders })
}
</script>

<template>
	<div ref="scroller" class="folders-screen" tabindex="-1">
		<FolderLevelHeader
			:hidden="headerHidden"
			:tree="tree"
			:level="level"
			:root="root"
			:atStart="atStart"
			:meta="figures === 'final' ? listedText(totals.folders, totals.bytes) : unsettledText(figures)"
			:includeSubfolders="props.includeSubfolders"
			:loading="props.folders.state.value !== 'ready'"
			@open="open"
			@cull="cullLevel"
			@update:includeSubfolders="emit('update:includeSubfolders', $event)" />
		<div class="folders-screen__body">
			<ContinueCard
				v-if="atStart && props.last != null && props.last.decided < props.last.total"
				:position="props.last"
				@continue="emit('continue')" />
			<FoldersProgress
				:titled="false"
				:root="root"
				:roots="props.roots.length"
				:progress="progress"
				:perRoot="perRoot"
				:figures="figures"
				:albumsDone="props.albumsDone ?? null" />
			<RejectsCardLine
				v-if="props.rejects !== null && figures === 'final'"
				:rows="levelRejectRows"
				:originalsProtected="props.originalsProtected"
				@delete="deleteRejects(null)" />
			<RawsCardLine
				v-if="rawsShown && filter === 'raws' && figures === 'final'"
				:rows="flat"
				@remove="removeRaws(null)" />
			<FoldersUpdating v-if="props.folders.updating.value !== null" :updating="props.folders.updating.value" />
			<div v-if="props.folders.updateFailed.value" class="folders-screen__notice" role="alert">
				<span>{{ t('honeycomb', 'Could not update the folders.') }}</span>
				<NcButton @click="props.folders.refresh">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
			</div>
			<FolderListFilters
				v-model:filter="filter"
				v-model:sort="sort"
				v-model:direction="direction"
				:counts="counts"
				:settled="figures === 'final'"
				:hideDone="toggle"
				:raws="rawsShown"
				@update:hideDone="emit('update:hideDone', $event)" />
			<p v-if="props.folders.state.value === 'ready' && hidden !== 'none'" class="folders-screen__hidden">
				<span>{{ hidden === 'all' ? t('honeycomb', 'Every folder here is done.') : hiddenDoneText(allShown.hidden) }}</span>
				<NcButton variant="tertiary" @click="emit('update:hideDone', false)">
					{{ hidden === 'all' ? t('honeycomb', 'Show done folders') : t('honeycomb', 'Show') }}
				</NcButton>
			</p>
			<FolderSplitLegend v-if="props.folders.state.value === 'ready' && !empty" />
			<p v-if="props.folders.state.value === 'loading'" class="folders-screen__state">
				{{ t('honeycomb', 'Loading the folders…') }}
			</p>
			<div v-else-if="props.folders.state.value === 'failed'" class="folders-screen__state" role="alert">
				<p>{{ t('honeycomb', 'Could not load the folders.') }}</p>
				<NcButton variant="primary" @click="props.folders.refresh">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
			</div>
			<p v-else-if="empty && hidden !== 'all'" class="folders-screen__state">
				{{ t('honeycomb', 'No folders here.') }}
			</p>
			<FolderLevelList
				v-else-if="filter === 'all' && !empty"
				ref="levelList"
				:level="level"
				:entries="entries"
				:own="own"
				:shown="rowWindow.shown.value"
				:includeSubfolders="props.includeSubfolders"
				:largest="totals.largest"
				:marking="props.marking"
				@cull="emit('cull', $event)"
				@open="open"
				@markDone="change('markDone', $event)"
				@cullNew="emit('cullNew', $event)"
				@menu="menuRow = $event"
				@markAllDone="emit('markAllDone', $event)"
				@reopenAll="emit('reopenAll', $event)" />
			<template v-else-if="filter !== 'all'">
				<FolderSortHeader v-model:sort="sort" v-model:direction="direction" />
				<section v-for="section in shownListing.sections" :key="section.root" class="folders-screen__section">
					<h3 v-if="listing.rootHeadings" class="folders-screen__root-heading">
						<span translate="no">{{ section.root }}</span>
						<span class="folders-screen__root-count">{{ formatNumber(section.count) }}</span>
					</h3>
					<template v-for="group in section.groups" :key="String(group.heading)">
						<h4 v-if="yearHeadingText(group.heading) !== null" class="folders-screen__year">
							{{ yearHeadingText(group.heading) }}
						</h4>
						<FolderListRow
							v-for="each in group.rows"
							:key="each.fileId"
							:ref="rowRef(each.fileId)"
							:row="each"
							:largest="totals.largest"
							:lead="each.fileId === lead"
							:busy="props.marking.has(each.fileId)"
							:parent="level === null ? undefined : parentBelow(level, each.path)"
							:raws="rawsShown && canRemoveRaws(each)"
							@raws="removeRaws(each)"
							@cull="cull(each, false)"
							@markDone="change('markDone', each)"
							@cullNew="emit('cullNew', { paths: [each.path], subfolders: false })"
							@menu="menuRow = each" />
					</template>
				</section>
			</template>
			<div v-if="props.folders.state.value === 'ready' && !empty && rowWindow.more.value" ref="sentinel" aria-hidden="true" />
			<FoldersWithoutPhotos :count="progress.withoutPhotos" />
			<slot />
		</div>
		<FolderMenu
			v-if="menuRow !== null"
			:row="menuRow"
			:originalsProtected="props.originalsProtected"
			@cull="cull(menuRow, $event)"
			@markDone="change('markDone', menuRow)"
			@reopen="change('reopen', menuRow)"
			@moveFolder="emit('moveFolder', { paths: [menuRow.path], subfolders: false }); menuRow = null"
			@browse="emit('browse', { paths: [menuRow.path], subfolders: false }); menuRow = null"
			@deleteRejects="deleteRejects({ path: menuRow.path, name: folderName(menuRow) })"
			@close="menuRow = null" />
		<LibraryRejectsDialog v-if="props.rejects !== null" :flow="props.rejects" />
		<LibraryRawsDialog v-if="props.raws !== null" :flow="props.raws" />
	</div>
</template>

<style scoped>
.folders-screen {
	overflow: auto;
	box-sizing: border-box;
	height: 100%;
}

.folders-screen__body {
	display: flex;
	flex-direction: column;
	gap: calc(3 * var(--default-grid-baseline));
	box-sizing: border-box;
	width: min(960px, 100%);
	margin: 0 auto;
	padding: 0 calc(4 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.folders-screen__hidden {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline);
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.folders-screen__state {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: calc(2 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}

.folders-screen__notice {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	border: 1px solid var(--color-error);
	border-radius: var(--border-radius-container);
}

.folders-screen__section {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.folders-screen__root-heading {
	display: flex;
	align-items: baseline;
	gap: calc(2 * var(--default-grid-baseline));
	margin: calc(2 * var(--default-grid-baseline)) 0 0;
	font-size: 15px;
}

.folders-screen__root-count,
.folders-screen__year {
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-variant-numeric: tabular-nums;
}

.folders-screen__year {
	margin: var(--default-grid-baseline) 0 0;
}
</style>
