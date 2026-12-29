<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesCleanup } from '../duplicates/cleanup-job.ts'
import type { DuplicatesRun } from '../duplicates/duplicates-run.ts'
import type { FolderPairsRun } from '../duplicates/folder-pairs-run.ts'
import type { PairRuleApi } from '../duplicates/pair-rule-run.ts'
import type { RecentCleanups } from '../duplicates/recent-cleanups.ts'
import type { DuplicateRemoval } from '../logic/duplicates-cleanup.ts'
import type { DuplicateFile, DuplicateGroup, DuplicateSort, DuplicateTab } from '../logic/duplicates.ts'
import type { FolderPair } from '../logic/folder-pairs.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, ref, shallowRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import DuplicateFolderPairs from './DuplicateFolderPairs.vue'
import DuplicateGroupDetail from './DuplicateGroupDetail.vue'
import DuplicateGroupRow from './DuplicateGroupRow.vue'
import DuplicatePairLock from './DuplicatePairLock.vue'
import DuplicatePairRule from './DuplicatePairRule.vue'
import DuplicatesCleanupCard from './DuplicatesCleanupCard.vue'
import DuplicatesConfirm from './DuplicatesConfirm.vue'
import DuplicatesRecent from './DuplicatesRecent.vue'
import DuplicatesRunCard from './DuplicatesRunCard.vue'
import PageTitleRow from './PageTitleRow.vue'
import { pairFollowText, pairTotalsText } from '../duplicates/cleanup-run-text.ts'
import { batchHeadText, batchTotalsText, removingOffText } from '../duplicates/cleanup-text.ts'
import { selectAllBlockedText } from '../duplicates/duplicates-text.ts'
import { batchRemovals, batchTotals, isBatchable, suggestedIds } from '../logic/duplicates-batch.ts'
import { removalOf } from '../logic/duplicates-cleanup.ts'
import { pairReview } from '../logic/duplicates-review.ts'
import { tierCounts, visibleGroups } from '../logic/duplicates.ts'
import { lockedSide, PAIR_STATE, pairGroups } from '../logic/folder-pairs.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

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
	/** The calls of the pair rule; without them an opened pair shows no rule (DUPLICATES-007). */
	pairRule?: PairRuleApi | null
	/** Opens *Selection folders* on a locked folder; null while the module is removed (DUPLICATES-006, ADR 0104). */
	openSelectionFolder?: ((folder: { folderId: number, path: string }) => void) | null
	/** *Recent cleanups* of the run log; null shows none (DUPLICATES-006.18). */
	recentCleanups?: RecentCleanups | null
}>(), {
	recentCleanups: null,
	folderPairs: null,
	openSelectionFolder: null,
	pairRule: null,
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
const byFolderTab = ref(true)
const byFolder = computed(() => props.folderPairs !== null && byFolderTab.value)
/** The pair whose groups the group list shows, until the user clears it; it follows the pair list as it loads again. */
const pickedPair = ref<FolderPair | null>(null)
const openPair = computed(() => pickedPair.value === null ? null : props.folderPairs?.pairs.value.find(({ id }) => id === pickedPair.value?.id) ?? pickedPair.value)
const lockedFolder = computed(() => (openPair.value === null ? null : lockedSide(openPair.value)))
/** *Open in Selection folders*: opens the module on the folder, then closes this page so it shows (DUPLICATES-006.15). */
function handOff(folder: { folderId: number, path: string }): void {
	props.openSelectionFolder?.(folder)
	emit('back')
}

/** Lists the pairs and the groups again once a rule changed their keepers. */
function ruleSaved(): void {
	fireAndLog(props.folderPairs?.reload() ?? Promise.resolve(), 'Listing the folder pairs after a rule failed')
	fireAndLog(props.duplicates.reload(), 'Listing the duplicate groups after a rule failed')
}

const counts = computed(() => openPair.value === null ? tierCounts(props.duplicates.groups.value) : { all: openPair.value.groups, exact: openPair.value.tiers.exact, same: openPair.value.tiers.same })
const listed = computed(() => openPair.value === null ? props.duplicates.groups.value : pairGroups(props.duplicates.groups.value, openPair.value))
const shown = computed(() => visibleGroups(listed.value, { tab: tab.value, sort: sort.value, needsDecision: needsDecision.value }))
const TABS = computed(() => [
	{ id: 'all' as const, name: t('honeycomb', 'All'), count: counts.value.all },
	{ id: 'exact' as const, name: t('honeycomb', 'Exact copies'), count: counts.value.exact },
	{ id: 'same' as const, name: t('honeycomb', 'Same image'), count: counts.value.same },
])
/** Goes back to the folder pairs and drops the pair filter. */
function showFolders(): void {
	byFolderTab.value = true
	pickedPair.value = null
}

/** Shows the groups that lie in both folders of a pair. */
function showPair(pair: FolderPair): void {
	pickedPair.value = pair
	byFolderTab.value = false
}

/** The group shown in the detail; one that left the list (dismissed, or gone after a new scan) closes it. */
const openGroup = computed(() => props.duplicates.groups.value.find((group) => group.id === openId.value) ?? null)
/** The removals the confirmation asks about, one group or a batch; nothing goes without it (DUPLICATES-006.4, DUPLICATES-007.4). */
const confirming = shallowRef<readonly DuplicateRemoval[]>([])
/** The groups of a pair's review that stay, shown in its confirmation; null for a group or a batch. */
const confirmStay = ref<number | null>(null)

/** Whether the list can tick groups: something can remove, and the admin allows it. */
const batching = computed(() => props.cleanup !== null && !props.originalsProtected)
const ticked = ref<ReadonlySet<string>>(new Set())
const keptOf = (group: DuplicateGroup) => props.duplicates.kept(group)
/** The ids a batch may take among the groups shown. */
const batchableIds = computed(() => suggestedIds(shown.value, keptOf))
const removals = computed(() => batchRemovals(shown.value, ticked.value, keptOf))
const totals = computed(() => batchTotals(removals.value))
/** *Review and move…* of the opened pair: the groups that follow its rule (DUPLICATES-007.14). */
const review = computed(() => (openPair.value === null ? null : pairReview(props.duplicates.groups.value, openPair.value, keptOf)))
const reviewTotals = computed(() => batchTotals(review.value?.removals ?? []))
const reviewing = computed(() => batching.value && review.value !== null && review.value.removals.length > 0 && removals.value.length === 0 && !props.cleanup?.going.value)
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
	confirmStay.value = null
	confirming.value = removal === null ? [] : [removal]
}

/** Opens the confirmation for the ticked groups. */
function askBatch(): void {
	confirmStay.value = null
	confirming.value = removals.value
}

/** Opens the confirmation for the groups that follow the opened pair's rule. */
function askReview(): void {
	confirmStay.value = review.value?.stay ?? null
	confirming.value = review.value?.removals ?? []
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
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Back to the cull'))" @click="emit('back')">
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
			<div
				v-if="props.folderPairs !== null"
				class="duplicates__tabs"
				data-duplicates-view-tabs
				role="tablist"
				:aria-label="t('honeycomb', 'Duplicates view')">
				<button
					type="button"
					role="tab"
					class="duplicates__tab"
					:aria-selected="byFolderTab"
					v-bind="tip(t('honeycomb', 'By folder'))"
					@click="showFolders()">
					{{ t('honeycomb', 'By folder') }}
				</button>
				<button
					type="button"
					role="tab"
					class="duplicates__tab"
					:aria-selected="!byFolderTab"
					v-bind="tip(t('honeycomb', 'By group'))"
					@click="byFolderTab = false">
					{{ t('honeycomb', 'By group') }}
				</button>
			</div>
			<a
				class="duplicates__tab duplicates__link"
				:href="cullUrl"
				v-bind="tip(t('honeycomb', 'Near-duplicates and bursts: see the series in the cull'), undefined, true)"
				@click.prevent="emit('back')">
				{{ t('honeycomb', 'Near-duplicates and bursts: see the series in the cull') }}
			</a>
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
					<NcButton
						variant="tertiary"
						data-pair-filter-clear
						v-bind="tip(t('honeycomb', 'Show all groups'))"
						@click="pickedPair = null">
						{{ t('honeycomb', 'Show all groups') }}
					</NcButton>
				</div>
				<DuplicatePairLock v-if="lockedFolder !== null" :side="lockedFolder" :open="props.openSelectionFolder === null ? null : handOff" />
				<DuplicatePairRule
					v-if="openPair !== null && props.pairRule !== null && openPair.state !== PAIR_STATE.SELECTION"
					:key="openPair.id"
					:pair="openPair"
					:api="props.pairRule"
					@ruleStored="ruleSaved" />
				<div class="duplicates__tabs" role="tablist" :aria-label="t('honeycomb', 'Kind of duplicate')">
					<button
						v-for="each in TABS"
						:key="each.id"
						type="button"
						role="tab"
						class="duplicates__tab"
						:aria-selected="tab === each.id"
						v-bind="tip(each.name)"
						@click="tab = each.id">
						{{ each.name }} <span>{{ each.count }}</span>
					</button>
				</div>
				<div class="duplicates__toolbar">
					<label class="duplicates__control">
						<input v-model="needsDecision" type="checkbox" v-bind="tip(t('honeycomb', 'Needs a decision'))">
						{{ t('honeycomb', 'Needs a decision') }}
					</label>
					<label v-if="batching" class="duplicates__control">
						<input
							type="checkbox"
							data-duplicate-select-all
							:checked="allTicked"
							v-bind="blockedTip(t('honeycomb', 'Select all suggested'), selectAllBlockedText(shown, batchableIds.length))"
							@change="tickAll(($event.target as HTMLInputElement).checked)">
						{{ t('honeycomb', 'Select all suggested') }}
					</label>
					<p v-else-if="props.originalsProtected" class="duplicates__control" data-duplicate-batch-off>
						{{ removingOffText() }}
					</p>
					<label class="duplicates__control">
						{{ t('honeycomb', 'Sort') }}
						<select v-model="sort" v-bind="tip(t('honeycomb', 'Sort'))">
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
			<DuplicatesRecent
				v-if="props.recentCleanups !== null && byFolder"
				:recent="props.recentCleanups"
				:originalsProtected="props.originalsProtected" />
			<div v-if="batching && removals.length > 0 && !props.cleanup?.going.value" class="duplicates__batch" data-duplicate-batch>
				<div class="duplicates__batch-sum">
					<strong>{{ batchHeadText(totals.groups) }}</strong>
					<span>{{ batchTotalsText(totals) }}</span>
				</div>
				<NcButton
					variant="primary"
					data-duplicate-batch-go
					v-bind="tip(t('honeycomb', 'Review and move to trash…'))"
					@click="askBatch()">
					{{ t('honeycomb', 'Review and move to trash…') }}
				</NcButton>
			</div>
			<div v-else-if="reviewing && review !== null" class="duplicates__batch" data-pair-review>
				<div class="duplicates__batch-sum">
					<strong>{{ pairFollowText(review.removals.length) }}</strong>
					<span>{{ pairTotalsText(reviewTotals, review.stay) }}</span>
				</div>
				<NcButton
					variant="primary"
					data-pair-review-go
					v-bind="tip(t('honeycomb', 'Review and move…'))"
					@click="askReview()">
					{{ t('honeycomb', 'Review and move…') }}
				</NcButton>
			</div>
			<DuplicatesConfirm
				v-if="confirming.length > 0 && props.cleanup !== null"
				:removals="confirming"
				:readMerges="props.cleanup.readMerges"
				:writeFlagsToXmp="props.writeFlagsToXmp"
				:stay="confirmStay"
				@cancel="confirming = []"
				@confirm="confirmRemove()" />
		</div>
	</div>
</template>

<style scoped src="./duplicates-view.css" />
