<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesCleanup } from '../duplicates/cleanup-job.ts'
import type { DuplicatesRun } from '../duplicates/duplicates-run.ts'
import type { DuplicateRemoval } from '../logic/duplicates-cleanup.ts'
import type { FolderPairsRun } from '../duplicates/folder-pairs-run.ts'
import type { DuplicateFile, DuplicateGroup, DuplicateSort, DuplicateTab } from '../logic/duplicates.ts'
import type { FolderPair } from '../logic/folder-pairs.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, ref, shallowRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import DuplicateFolderPairs from './DuplicateFolderPairs.vue'
import DuplicateGroupDetail from './DuplicateGroupDetail.vue'
import DuplicateGroupRow from './DuplicateGroupRow.vue'
import DuplicatesCleanupCard from './DuplicatesCleanupCard.vue'
import DuplicatesRunCard from './DuplicatesRunCard.vue'
import PageTitleRow from './PageTitleRow.vue'
import { batchHeadText, batchMergeText, batchTotalsText, confirmFacts, confirmLabel, confirmTitle, mergeText, notInSidecarsText, removingOffText } from '../duplicates/cleanup-text.ts'
import { batchRemovals, batchTotals, isBatchable, suggestedIds } from '../logic/duplicates-batch.ts'
import { removalOf } from '../logic/duplicates-cleanup.ts'
import { keeperMerge, mergeIsEmpty } from '../logic/duplicates-merge.ts'
import { tierCounts, visibleGroups } from '../logic/duplicates.ts'
import { pairGroups } from '../logic/folder-pairs.ts'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The run and the groups, kept by the app shell so the run goes on while the view is closed (DUPLICATES-004). */
	duplicates: DuplicatesRun
	/** The library roots; a scan needs one (DUPLICATES-004.3). */
	roots?: readonly string[]
	imageUrl: (file: DuplicateFile) => string
	/** The larger preview of a copy in the group detail. */
	previewUrl: (file: DuplicateFile) => string
	/** The cleanup job; without it nothing can be removed (DUPLICATES-006). */
	cleanup?: DuplicatesCleanup | null
	/** While the admin protects the originals no copy is removed (ADR 0079). */
	originalsProtected?: boolean
	/** Whether picks and rejects are written to sidecars too. */
	writeFlagsToXmp?: boolean
	/** The folder pairs; without them the page is the group list alone. */
	folderPairs?: FolderPairsRun | null
}>(), {
	folderPairs: null,
	roots: () => [],
	cleanup: null,
	originalsProtected: false,
	writeFlagsToXmp: true,
})

const emit = defineEmits<{
	/** Closes the view and goes back to the cull; the run goes on. */
	back: []
}>()

const openId = ref<string | null>(null)
const tab = ref<DuplicateTab>('all')
const sort = ref<DuplicateSort>('saved')
const needsDecision = ref(false)
/** The first view is the folder pairs, when the page has them (DUPLICATES-004.13). */
const view = ref<'folder' | 'group'>('folder')
const byFolder = computed(() => props.folderPairs !== null && view.value === 'folder')
/** The pair whose groups the group list shows, until the user clears it. */
const openPair = ref<FolderPair | null>(null)

const counts = computed(() => tierCounts(props.duplicates.groups.value))
const listed = computed(() => openPair.value === null ? props.duplicates.groups.value : pairGroups(props.duplicates.groups.value, openPair.value))
const shown = computed(() => visibleGroups(listed.value, { tab: tab.value, sort: sort.value, needsDecision: needsDecision.value }))
const TABS = computed(() => [
	{ id: 'all' as const, name: t('honeycomb', 'All'), count: counts.value.all },
	{ id: 'exact' as const, name: t('honeycomb', 'Exact copies'), count: counts.value.exact },
	{ id: 'same' as const, name: t('honeycomb', 'Same image'), count: counts.value.same },
])
/** Shows the groups that lie in both folders of a pair. */
function showPair(pair: FolderPair): void {
	openPair.value = pair
	view.value = 'group'
}

/** The group shown in the detail; one that left the list (dismissed, or gone after a new scan) closes it. */
const openGroup = computed(() => props.duplicates.groups.value.find((group) => group.id === openId.value) ?? null)
/** The removals the confirmation asks about, one group or a batch; nothing goes without it (DUPLICATES-006.4, DUPLICATES-007.4). */
const confirming = shallowRef<readonly DuplicateRemoval[]>([])
const confirmation = computed(() => {
	const removals = confirming.value
	if (removals.length === 0) {
		return null
	}
	const totals = batchTotals(removals)
	const merges = removals.map((removal) => keeperMerge(removal.group, removal.keeper))
	return {
		copies: totals.copies,
		facts: confirmFacts(totals.copies, totals.files, totals.bytes, totals.groups),
		merge: removals.length === 1 ? mergeText(merges[0]!) : batchMergeText(merges.filter((merge) => !mergeIsEmpty(merge)).length, removals.length),
		flagsOnlyHere: !props.writeFlagsToXmp && merges.some((merge) => merge.decision.flag !== undefined || merge.decision.keepRaw !== undefined),
	}
})

/** Whether the list can tick groups: something can remove, and the admin allows it. */
const batching = computed(() => props.cleanup !== null && !props.originalsProtected)
const ticked = ref<ReadonlySet<string>>(new Set())
const keptOf = (group: DuplicateGroup) => props.duplicates.kept(group)
/** The ids a batch may take among the groups shown. */
const batchableIds = computed(() => suggestedIds(shown.value, keptOf))
const removals = computed(() => batchRemovals(shown.value, ticked.value, keptOf))
const totals = computed(() => batchTotals(removals.value))
const allTicked = computed(() => batchableIds.value.length > 0 && batchableIds.value.every((id) => ticked.value.has(id)))

/** Ticks or unticks one group. */
function tick(id: string, on: boolean): void {
	const next = new Set(ticked.value)
	if (on) {
		next.add(id)
	} else {
		next.delete(id)
	}
	ticked.value = next
}

/** Ticks every batchable group shown, or unticks them (DUPLICATES-007.2). */
function tickAll(on: boolean): void {
	const next = new Set(ticked.value)
	for (const id of batchableIds.value) {
		if (on) {
			next.add(id)
		} else {
			next.delete(id)
		}
	}
	ticked.value = next
}

/** Opens the confirmation for the kept choice of the group. */
function askRemove(group: DuplicateGroup): void {
	const removal = removalOf(group, props.duplicates.kept(group))
	confirming.value = removal === null ? [] : [removal]
}

/** Opens the confirmation for the ticked groups. */
function askBatch(): void {
	confirming.value = removals.value
}

/** Starts the cleanup the user confirmed and closes the group. */
function confirmRemove(): void {
	const confirmed = confirming.value
	confirming.value = []
	if (confirmed.length > 0 && props.cleanup !== null) {
		openId.value = null
		ticked.value = new Set()
		props.cleanup.start(confirmed)
	}
}

/** Where the cull and its series are; the link also works as a plain address. */
const cullUrl = generateUrl('/apps/honeycomb/')

const loadFailed = computed(() => props.duplicates.problem.value === 'load' && !props.duplicates.groupsLoaded.value)
</script>

<template>
	<div>
		<PageTitleRow class="page-title-row--page-width">
			{{ t('honeycomb', 'Duplicates') }}
			<template #actions>
				<NcButton variant="tertiary" @click="emit('back')">
					<template #icon>
						<AppIcon name="back" />
					</template>
					{{ t('honeycomb', 'Back to the cull') }}
				</NcButton>
			</template>
		</PageTitleRow>
		<div class="page-column duplicates">
			<p class="duplicates__intro">
				{{ t('honeycomb', 'Finds copies of the same photo in your library: the same shot saved more than once. Shots of one scene to choose among are series, in the cull. Nothing is removed without your confirmation.') }}
			</p>
			<DuplicatesRunCard :duplicates="props.duplicates" :hasRoots="props.roots.length > 0" />
			<DuplicatesCleanupCard v-if="props.cleanup !== null && props.cleanup.phase.value !== null" :cleanup="props.cleanup" />
			<div v-if="props.folderPairs !== null" class="duplicates__tabs" data-duplicates-view-tabs role="tablist" :aria-label="t('honeycomb', 'Duplicates view')">
				<button
					type="button"
					role="tab"
					class="duplicates__tab"
					:aria-selected="view === 'folder'"
					@click="view = 'folder'; openPair = null">
					{{ t('honeycomb', 'By folder') }}
				</button>
				<button
					type="button"
					role="tab"
					class="duplicates__tab"
					:aria-selected="view === 'group'"
					@click="view = 'group'">
					{{ t('honeycomb', 'By group') }}
				</button>
			</div>
			<DuplicateFolderPairs
				v-if="props.folderPairs !== null && byFolder"
				:pairs="props.folderPairs.pairs.value"
				:loaded="props.folderPairs.loaded.value"
				:failed="props.folderPairs.failed.value"
				:roots="props.roots"
				@retry="props.folderPairs.reload()"
				@open="showPair" />
			<template v-else-if="props.duplicates.groupsLoaded.value">
				<div v-if="openPair !== null" class="duplicates__pair" data-pair-filter>
					<span>{{ t('honeycomb', 'Groups in {a} and {b}', { a: openPair.a.path, b: openPair.b.path }) }}</span>
					<NcButton variant="tertiary" data-pair-filter-clear @click="openPair = null">
						{{ t('honeycomb', 'Show all groups') }}
					</NcButton>
				</div>
				<div class="duplicates__tabs" role="tablist" :aria-label="t('honeycomb', 'Kind of duplicate')">
					<button
						v-for="each in TABS"
						:key="each.id"
						type="button"
						role="tab"
						class="duplicates__tab"
						:aria-selected="tab === each.id"
						@click="tab = each.id">
						{{ each.name }} <span>{{ each.count }}</span>
					</button>
				</div>
				<a class="duplicates__tab duplicates__link" :href="cullUrl" @click.prevent="emit('back')">
					{{ t('honeycomb', 'Near-duplicates and bursts: see the series in the cull') }}
				</a>
				<div class="duplicates__toolbar">
					<label class="duplicates__control">
						<input v-model="needsDecision" type="checkbox">
						{{ t('honeycomb', 'Needs a decision') }}
					</label>
					<label v-if="batching" class="duplicates__control">
						<input
							type="checkbox"
							data-duplicate-select-all
							:checked="allTicked"
							:disabled="batchableIds.length === 0"
							@change="tickAll(($event.target as HTMLInputElement).checked)">
						{{ t('honeycomb', 'Select all suggested') }}
					</label>
					<p v-else-if="props.originalsProtected" class="duplicates__control" data-duplicate-batch-off>
						{{ removingOffText() }}
					</p>
					<label class="duplicates__control">
						{{ t('honeycomb', 'Sort') }}
						<select v-model="sort">
							<option value="saved">{{ t('honeycomb', 'Most saved') }}</option>
							<option value="tier">{{ t('honeycomb', 'Tier') }}</option>
						</select>
					</label>
				</div>
				<NcNoteCard v-if="props.duplicates.problem.value === 'dismiss'" type="error">
					{{ t('honeycomb', 'Could not mark the group as not duplicates. Try again.') }}
				</NcNoteCard>
				<div class="duplicates__body" :class="{ 'duplicates__body--open': openGroup !== null }">
					<div class="duplicates__list">
						<ul v-if="shown.length > 0" class="duplicates__groups" :aria-label="t('honeycomb', 'Groups')">
							<DuplicateGroupRow
								v-for="group in shown"
								:key="group.id"
								:group="group"
								:open="group.id === openId"
								:selectable="batching"
								:selected="ticked.has(group.id)"
								:batchable="isBatchable(group, keptOf(group))"
								:imageUrl="props.imageUrl"
								@select="tick(group.id, $event)"
								@open="openId = group.id" />
						</ul>
						<p v-else class="duplicates__empty">
							{{ t('honeycomb', 'No copies found.') }}
						</p>
					</div>
					<DuplicateGroupDetail
						v-if="openGroup !== null"
						:key="openGroup.id"
						:group="openGroup"
						:kept="props.duplicates.kept(openGroup)"
						:previewUrl="props.previewUrl"
						:dismiss="() => props.duplicates.dismiss(openGroup!)"
						:removable="props.cleanup !== null && !props.cleanup.going.value"
						:originalsProtected="props.originalsProtected"
						@remove="askRemove(openGroup)"
						@back="openId = null"
						@keepInstead="props.duplicates.keepInstead(openGroup, $event)"
						@toggle="props.duplicates.toggle(openGroup, $event)"
						@keepAll="props.duplicates.keepAll(openGroup)" />
				</div>
			</template>
			<NcNoteCard v-else-if="loadFailed" type="error">
				{{ t('honeycomb', 'Could not load the groups. Try again.') }}
			</NcNoteCard>
			<p
				v-else
				class="duplicates__loading"
				data-duplicates-loading
				role="status">
				{{ t('honeycomb', 'Loading groups…') }}
			</p>
			<div v-if="batching && removals.length > 0 && !props.cleanup?.going.value" class="duplicates__batch" data-duplicate-batch>
				<div class="duplicates__batch-sum">
					<strong>{{ batchHeadText(totals.groups) }}</strong>
					<span>{{ batchTotalsText(totals) }}</span>
				</div>
				<NcButton variant="primary" data-duplicate-batch-go @click="askBatch()">
					{{ t('honeycomb', 'Review and move to trash…') }}
				</NcButton>
			</div>
			<ConfirmDialog
				v-if="confirmation !== null"
				:title="confirmTitle(confirmation.copies)"
				:confirmLabel="confirmLabel(confirmation.copies)"
				cancel
				danger
				focusCancel
				@cancel="confirming = []"
				@confirm="confirmRemove()">
				<div class="duplicates__confirm" data-duplicate-confirm>
					<p>{{ t('honeycomb', 'Only the copies marked Remove go; the kept copy stays where it is.') }}</p>
					<table>
						<tbody>
							<tr v-for="fact in confirmation.facts" :key="fact.label">
								<td>{{ fact.label }}</td>
								<td>{{ fact.value }}</td>
							</tr>
						</tbody>
					</table>
					<p data-duplicate-merge>
						{{ confirmation.merge }}
					</p>
					<p v-if="confirmation.flagsOnlyHere">
						{{ notInSidecarsText() }}
					</p>
					<p>{{ t('honeycomb', 'Everything goes to the Nextcloud trash bin; nothing is deleted for good. You can restore all of it afterwards. Sidecars leave with their photo.') }}</p>
				</div>
			</ConfirmDialog>
		</div>
	</div>
</template>

<style scoped>
.duplicates__batch {
	position: sticky;
	bottom: 0;
	z-index: 2;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
	border-top: 1px solid var(--color-border);
	background: var(--color-main-background);
	box-shadow: 0 -2px 8px var(--color-box-shadow);
}

.duplicates__batch-sum {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 200px;
}

.duplicates__confirm p {
	margin: 0 0 var(--default-grid-baseline);
}

.duplicates__confirm td {
	padding: 0 calc(2 * var(--default-grid-baseline)) 0 0;
}

.duplicates {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.duplicates__intro,
.duplicates__empty {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.duplicates__tabs {
	display: flex;
	gap: var(--default-grid-baseline);
	overflow-x: auto;
	border-bottom: 1px solid var(--color-border);
}

.duplicates__tab {
	min-height: var(--default-clickable-area);
	padding: 0 calc(3 * var(--default-grid-baseline));
	border: 0;
	border-bottom: 3px solid transparent;
	background: none;
	color: inherit;
	white-space: nowrap;
	cursor: pointer;
}

.duplicates__tab[aria-selected="true"] {
	border-bottom-color: var(--color-primary-element);
	font-weight: bold;
}

.duplicates__pair {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	overflow-wrap: anywhere;
}

.duplicates__link {
	display: inline-flex;
	align-items: center;
	align-self: flex-start;
	min-height: var(--default-clickable-area);
	color: var(--color-primary-element);
	text-decoration: underline;
}

.duplicates__toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.duplicates__control {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-height: var(--default-clickable-area);
}

.duplicates__body {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: calc(4 * var(--default-grid-baseline));
	align-items: start;
}

@media (min-width: 768px) {
	.duplicates__body--open {
		grid-template-columns: minmax(240px, 1fr) minmax(0, 2fr);
	}
}

@media (max-width: 767px) {
	.duplicates__body--open .duplicates__list {
		display: none;
	}
}

.duplicates__groups {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
}
</style>
