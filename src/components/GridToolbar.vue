<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ToolbarDone, ToolbarFolders, ToolbarProgress, ToolbarSelection, ToolbarTasks, ToolbarView } from '../grid/grid-toolbar.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { Flag } from '../logic/decision.ts'
import type { SortOrder } from '../logic/picture-order.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcPopover from '@nextcloud/vue/components/NcPopover'
import AppIcon from './AppIcon.vue'
import CullProgress from './CullProgress.vue'
import DecidedCount from './DecidedCount.vue'
import FlagFilter from './FlagFilter.vue'
import GridMoreMenu from './GridMoreMenu.vue'
import GridSelectionRow from './GridSelectionRow.vue'
import ModeLabel from './ModeLabel.vue'
import { countLineText } from '../browse/view-text.ts'
import { doneBadgeText, markDoneTip } from '../folders/grid-done-text.ts'
import { compareSeriesLabel } from '../grid/grid-task-text.ts'
import { COMPARED } from '../grid/grid-toolbar.ts'
import { foundCountText } from '../search/search-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	folders: ToolbarFolders
	view: ToolbarView
	progress: ToolbarProgress
	selection: ToolbarSelection
	tasks: ToolbarTasks
	/** The open folder's done status; null when the grid may not mark it (FOLDERS-008.19). */
	done?: ToolbarDone | null
	/** Whether the phone's search field takes the first row (SEARCH-001.2). */
	searching?: boolean
	/** The view the mode label names, where it is not the folder's: search results are *Browse* (BROWSE-002.18). */
	modeView?: PageView
}>()

const emit = defineEmits<{
	changeFolders: []
	/** Show *Folders*, the start screen. */
	home: []
	/** Back to *Folders*, which opened the cull. */
	back: []
	/** Show or hide the folder tree (BROWSE-001.5). */
	toggleTree: []
	/** Open the folder tree as a drawer or bottom sheet (BROWSE-001.6). */
	openTree: []
	'update:tileSize': [size: number]
	'update:groupByFolder': [group: boolean]
	'update:fileNames': [shown: boolean]
	'update:flags': [flags: ReadonlySet<Flag>]
	'update:filtersOpen': [open: boolean]
	'update:sortOrder': [order: SortOrder]
	'update:selecting': [selecting: boolean]
	selectAll: []
	selectNone: []
	reviewRejects: []
	compareSeries: []
	compareTwo: []
	reduceSeries: []
	removeRaws: []
	clearFlags: []
	writeXmp: []
	move: []
	moveAll: []
	resume: []
	openSettings: []
	markDone: []
	reopen: []
}>()

const moreShown = ref(false)

/** Closes the More menu, then runs the chosen action, so no menu stays above the dialog it opens. */
function fromMenu(action: () => void) {
	moreShown.value = false
	action()
}

const filtersLabel = computed(() => (props.view.activeFilters > 0
	? t('honeycomb', 'Filters ({count})', { count: formatNumber(props.view.activeFilters) })
	: t('honeycomb', 'Filters')))

/** The parent folders of a single open folder, outermost first; none for several folders. */
const parents = computed(() => {
	const { paths } = props.folders.set
	return paths.length === 1 ? paths[0]!.split('/').filter((segment) => segment !== '').slice(0, -1) : []
})

/** The mark after the folder button's name that tells it opens a list (BROWSE-001.6). */
const OPENS_MARK = '▾'

const setName = computed(() => {
	const { paths, subfolders } = props.folders.set
	if (paths.length === 1) {
		const name = paths[0]!.split('/').pop()!
		return subfolders ? t('honeycomb', '{name} + subfolders', { name }, undefined, PLAIN_TEXT) : name
	}
	const count = formatNumber(paths.length)
	return subfolders
		? n('honeycomb', '{count} folder + subfolders', '{count} folders + subfolders', paths.length, { count })
		: n('honeycomb', '{count} folder', '{count} folders', paths.length, { count })
})

/** *Browse*'s count line with `label` for the decided number (BROWSE-002), over search results that of the found photos. */
function browseCountText(label: string | null): string {
	if (props.progress.found === true) {
		return foundCountText(props.progress.total, props.progress.shown)
	}
	return countLineText(props.progress.total, props.progress.decided, props.progress.shown, props.progress.partial, label)
}
</script>

<template>
	<div class="grid-toolbar" :class="{ 'grid-toolbar--selecting': props.selection.selecting, 'grid-toolbar--searching': props.searching }">
		<div class="grid-toolbar__row grid-toolbar__row--folder">
			<ModeLabel class="grid-toolbar__mode" :view="props.modeView ?? props.view.pageView" :progress="props.progress" />
			<nav class="grid-toolbar__crumbs" :class="{ 'grid-toolbar__crumbs--tree': props.folders.tree !== undefined }" :aria-label="t('honeycomb', 'Breadcrumb')">
				<NcButton
					v-if="props.folders.tree !== undefined"
					class="grid-toolbar__tree"
					variant="tertiary"
					:ariaLabel="t('honeycomb', 'Folder tree')"
					:aria-pressed="props.folders.tree"
					v-bind="tip(t('honeycomb', 'Folder tree'))"
					@click="emit('toggleTree')">
					<template #icon>
						<AppIcon name="tree" />
					</template>
				</NcButton>
				<NcButton
					v-if="props.folders.back"
					variant="tertiary"
					:ariaLabel="t('honeycomb', 'Back to folders')"
					v-bind="tip(t('honeycomb', 'Back to folders'))"
					@click="emit('back')">
					<template #icon>
						<AppIcon name="back" />
					</template>
				</NcButton>
				<NcButton
					v-else
					variant="tertiary"
					:ariaLabel="t('honeycomb', 'Home')"
					v-bind="tip(t('honeycomb', 'Home'))"
					@click="emit('home')">
					<template #icon>
						<AppIcon name="home" />
					</template>
				</NcButton>
				<NcButton
					v-if="props.folders.tree !== undefined"
					class="grid-toolbar__folder-button"
					variant="tertiary"
					:aria-label="t('honeycomb', 'Folders, current: {name}', { name: setName }, undefined, PLAIN_TEXT)"
					v-bind="tip(t('honeycomb', 'Folders, current: {name}', { name: setName }, undefined, PLAIN_TEXT))"
					@click="emit('openTree')">
					<template #icon>
						<AppIcon name="folder" />
					</template>
					<span translate="no">{{ setName }}</span> {{ OPENS_MARK }}
				</NcButton>
				<span class="grid-toolbar__separator" aria-hidden="true">/</span>
				<button
					type="button"
					class="grid-toolbar__set"
					:aria-label="t('honeycomb', '{set}. Change folders: {paths}', { set: setName, paths: props.folders.set.paths.join(', ') }, undefined, PLAIN_TEXT)"
					v-bind="tip(t('honeycomb', '{set}. Change folders: {paths}', { set: setName, paths: props.folders.set.paths.join(', ') }, undefined, PLAIN_TEXT))"
					@click="emit('changeFolders')">
					<span v-if="parents.length > 0" class="grid-toolbar__parents">
						<template v-for="(segment, i) in parents" :key="i">
							<span class="grid-toolbar__segment" translate="no">{{ segment }}</span>
							<span class="grid-toolbar__segment-separator" aria-hidden="true">/</span>
						</template>
					</span>
					<span class="grid-toolbar__leaf">{{ setName }}</span>
				</button>
				<span v-if="props.done?.at != null" data-done-badge class="grid-toolbar__done">{{ doneBadgeText(props.done.at) }}</span>
			</nav>
			<slot name="back" />
			<slot name="search" />
			<NcButton
				v-if="props.tasks.resumeOffered"
				data-resume-offer
				variant="secondary"
				:ariaLabel="t('honeycomb', 'Continue where you left off')"
				v-bind="tip(t('honeycomb', 'Continue where you left off'))"
				@click="emit('resume')">
				<template #icon>
					<AppIcon name="resume" />
				</template>
				{{ t('honeycomb', 'Resume') }}
			</NcButton>
			<NcButton
				class="grid-toolbar__select"
				variant="tertiary"
				:ariaLabel="props.selection.selecting && props.selection.selected > 0 ? t('honeycomb', 'Select: {count} selected', { count: formatNumber(props.selection.selected) }) : t('honeycomb', 'Select')"
				v-bind="tip(t('honeycomb', 'Select'))"
				:aria-pressed="props.selection.selecting"
				@click="emit('update:selecting', !props.selection.selecting)">
				<template #icon>
					<AppIcon name="select" />
				</template>
				<span v-if="props.selection.selecting && props.selection.selected > 0" class="grid-toolbar__badge grid-toolbar__badge--pressed" aria-hidden="true">{{ formatNumber(props.selection.selected) }}</span>
			</NcButton>
			<NcButton
				v-if="!props.tasks.originalsProtected"
				class="grid-toolbar__wide"
				variant="tertiary"
				:ariaLabel="props.tasks.rejected > 0 ? t('honeycomb', 'Review rejects: {count}', { count: formatNumber(props.tasks.rejected) }) : t('honeycomb', 'Review rejects')"
				v-bind="blockedTip(t('honeycomb', 'Review rejects'), props.tasks.filesOff ?? (props.tasks.rejected === 0 ? t('honeycomb', 'Nothing is rejected') : null), keyCap('review-rejects'))"
				@click="emit('reviewRejects')">
				<template #icon>
					<AppIcon name="review" />
				</template>
				<span v-if="props.tasks.rejected > 0" class="grid-toolbar__badge" aria-hidden="true">{{ formatNumber(props.tasks.rejected) }}</span>
			</NcButton>
			<NcButton
				v-if="props.tasks.filesOff === null"
				class="grid-toolbar__wide"
				variant="tertiary"
				:ariaLabel="compareSeriesLabel(props.tasks.series)"
				v-bind="blockedTip(t('honeycomb', 'Compare series'), props.tasks.series === 0 ? t('honeycomb', 'No series left to compare') : null, keyCap('compare'))"
				@click="emit('compareSeries')">
				<template #icon>
					<AppIcon name="compare" />
				</template>
				<span v-if="props.tasks.series > 0" class="grid-toolbar__badge" aria-hidden="true">{{ formatNumber(props.tasks.series) }}</span>
			</NcButton>
			<NcPopover v-model:shown="moreShown" placement="bottom-end">
				<template #trigger>
					<NcButton variant="tertiary" :ariaLabel="t('honeycomb', 'More')" v-bind="tip(t('honeycomb', 'More'))">
						<template #icon>
							<AppIcon name="more" />
						</template>
					</NcButton>
				</template>
				<GridMoreMenu
					:folders="props.folders.count"
					:tileSize="props.view.tileSize"
					:groupByFolder="props.view.groupByFolder"
					:fileNames="props.view.fileNames"
					:sortOrder="props.view.sortOrder"
					:rawRemovable="props.tasks.rawRemovable"
					:clearable="props.tasks.clearable"
					:xmpToWrite="props.tasks.xmpToWrite"
					:movable="props.tasks.movable"
					:moveBlocked="props.tasks.moveBlocked"
					:allMovable="props.tasks.allMovable"
					:moveFiltered="props.view.activeFilters > 0"
					:resumeName="props.tasks.resumeName"
					:rejected="props.tasks.rejected"
					:series="props.tasks.series"
					:comparable="props.selection.selected === COMPARED"
					:reducible="props.tasks.reducible"
					:originalsProtected="props.tasks.originalsProtected"
					:filesOff="props.tasks.filesOff"
					:doneState="props.done?.state ?? null"
					@update:tileSize="emit('update:tileSize', $event)"
					@update:groupByFolder="emit('update:groupByFolder', $event)"
					@update:fileNames="emit('update:fileNames', $event)"
					@update:sortOrder="emit('update:sortOrder', $event)"
					@removeRaws="fromMenu(() => emit('removeRaws'))"
					@clearFlags="fromMenu(() => emit('clearFlags'))"
					@writeXmp="fromMenu(() => emit('writeXmp'))"
					@move="fromMenu(() => emit('move'))"
					@moveAll="fromMenu(() => emit('moveAll'))"
					@resume="fromMenu(() => emit('resume'))"
					@reviewRejects="fromMenu(() => emit('reviewRejects'))"
					@compareSeries="fromMenu(() => emit('compareSeries'))"
					@compareTwo="fromMenu(() => emit('compareTwo'))"
					@reduceSeries="fromMenu(() => emit('reduceSeries'))"
					@openSettings="fromMenu(() => emit('openSettings'))"
					@markDone="fromMenu(() => emit('markDone'))"
					@reopen="fromMenu(() => emit('reopen'))" />
			</NcPopover>
		</div>
		<div class="grid-toolbar__row grid-toolbar__row--view">
			<FlagFilter
				:flags="props.view.flags"
				:counts="props.view.flagCounts"
				compact
				@update:flags="emit('update:flags', $event)" />
			<NcButton
				class="grid-toolbar__filters"
				variant="tertiary"
				:ariaLabel="filtersLabel"
				v-bind="tip(t('honeycomb', 'Filter'), keyCap('filter-bar'))"
				:aria-pressed="props.view.filtersOpen"
				:aria-expanded="props.view.filtersOpen"
				@click="emit('update:filtersOpen', !props.view.filtersOpen)">
				<template #icon>
					<AppIcon name="filter" />
				</template>
				<span
					v-if="props.view.activeFilters > 0"
					class="grid-toolbar__badge"
					:class="{ 'grid-toolbar__badge--pressed': props.view.filtersOpen }"
					aria-hidden="true">
					{{ formatNumber(props.view.activeFilters) }}
				</span>
			</NcButton>
			<CullProgress
				v-if="props.view.pageView === 'cull'"
				:decided="props.progress.decided"
				:total="props.progress.total"
				:shown="props.progress.shown"
				:cut="props.progress.cut ?? false"
				:count="props.progress.count" />
			<span v-else class="grid-toolbar__count">
				<DecidedCount
					:decided="props.progress.decided"
					:total="props.progress.total"
					:count="props.progress.count"
					:text="browseCountText" />
			</span>
			<span class="grid-toolbar__spacer" />
			<slot name="saveState" />
			<NcButton
				v-if="props.done != null && props.done.state !== 'done'"
				data-mark-done
				:ariaLabel="t('honeycomb', 'Mark done')"
				:variant="props.done.state === 'complete' ? 'primary' : 'secondary'"
				v-bind="tip(markDoneTip(props.done.undecided))"
				@click="emit('markDone')">
				<template #icon>
					<AppIcon name="check" />
				</template>
				{{ t('honeycomb', 'Mark done') }}
			</NcButton>
			<NcButton
				v-else-if="props.done != null"
				data-reopen
				variant="secondary"
				v-bind="tip(t('honeycomb', 'Reopen'))"
				@click="emit('reopen')">
				{{ t('honeycomb', 'Reopen') }}
			</NcButton>
			<GridSelectionRow
				v-if="props.selection.selecting"
				:selected="props.selection.selected"
				:filtersOpen="props.view.filtersOpen"
				:activeFilters="props.view.activeFilters"
				@selectAll="emit('selectAll')"
				@selectNone="emit('selectNone')"
				@update:filtersOpen="emit('update:filtersOpen', $event)"
				@done="emit('update:selecting', false)" />
		</div>
	</div>
</template>

<style scoped src="./grid-toolbar.css" />
