<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesRun } from '../duplicates/duplicates-run.ts'
import type { DuplicateFile, DuplicateSort, DuplicateTab } from '../logic/duplicates.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import DuplicateGroupDetail from './DuplicateGroupDetail.vue'
import DuplicateGroupRow from './DuplicateGroupRow.vue'
import DuplicatesRunCard from './DuplicatesRunCard.vue'
import PageTitleRow from './PageTitleRow.vue'
import { tierCounts, visibleGroups } from '../logic/duplicates.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The run and the groups, kept by the app shell so the run goes on while the view is closed (DUPLICATES-004). */
	duplicates: DuplicatesRun
	/** The library roots; a scan needs one (DUPLICATES-004.3). */
	roots?: readonly string[]
	imageUrl: (file: DuplicateFile) => string
	/** The larger preview of a copy in the group detail. */
	previewUrl: (file: DuplicateFile) => string
}>(), {
	roots: () => [],
})

const emit = defineEmits<{
	/** Closes the view and goes back to the cull; the run goes on. */
	back: []
}>()

const openId = ref<string | null>(null)
const tab = ref<DuplicateTab>('all')
const sort = ref<DuplicateSort>('saved')
const needsDecision = ref(false)

const counts = computed(() => tierCounts(props.duplicates.groups.value))
const shown = computed(() => visibleGroups(props.duplicates.groups.value, { tab: tab.value, sort: sort.value, needsDecision: needsDecision.value }))
const TABS = computed(() => [
	{ id: 'all' as const, name: t('honeycomb', 'All'), count: counts.value.all },
	{ id: 'exact' as const, name: t('honeycomb', 'Exact copies'), count: counts.value.exact },
	{ id: 'same' as const, name: t('honeycomb', 'Same image'), count: counts.value.same },
])
/** The group shown in the detail; one that left the list (dismissed, or gone after a new scan) closes it. */
const openGroup = computed(() => props.duplicates.groups.value.find((group) => group.id === openId.value) ?? null)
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
				{{ t('honeycomb', 'Finds copies of the same photo in your library. Nothing is removed on this page.') }}
			</p>
			<DuplicatesRunCard :duplicates="props.duplicates" :hasRoots="props.roots.length > 0" />
			<template v-if="props.duplicates.groupsLoaded.value">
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
					<button
						type="button"
						role="tab"
						class="duplicates__tab"
						aria-disabled="true"
						:aria-selected="tab === 'near'"
						@click="tab = 'near'">
						{{ t('honeycomb', 'Near-duplicates and bursts') }}
					</button>
				</div>
				<NcNoteCard v-if="tab === 'near'" type="info">
					<p>
						<strong>{{ t('honeycomb', 'These are shots of one scene, not copies.') }}</strong>
					</p>
					<p>{{ t('honeycomb', 'Series groups bursts and brackets, where you pick and reject. Duplicates never cleans them up.') }}</p>
				</NcNoteCard>
				<template v-else>
					<div class="duplicates__toolbar">
						<label class="duplicates__control">
							<input v-model="needsDecision" type="checkbox">
							{{ t('honeycomb', 'Needs a decision') }}
						</label>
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
									:imageUrl="props.imageUrl"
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
							@back="openId = null"
							@keepInstead="props.duplicates.keepInstead(openGroup, $event)"
							@toggle="props.duplicates.toggle(openGroup, $event)"
							@keepAll="props.duplicates.keepAll(openGroup)"
							@notDuplicates="fireAndLog(props.duplicates.dismiss(openGroup), 'Dismissing a duplicate group failed')" />
					</div>
				</template>
			</template>
			<NcNoteCard v-else-if="loadFailed" type="error">
				{{ t('honeycomb', 'Could not load the groups. Try again.') }}
			</NcNoteCard>
		</div>
	</div>
</template>

<style scoped>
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

.duplicates__tab[aria-disabled="true"] {
	color: var(--color-text-maxcontrast);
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
