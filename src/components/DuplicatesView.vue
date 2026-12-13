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
import DuplicateGroupRow from './DuplicateGroupRow.vue'
import DuplicatesRunCard from './DuplicatesRunCard.vue'
import PageTitleRow from './PageTitleRow.vue'
import { tierCounts, visibleGroups } from '../logic/duplicates.ts'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The run and the groups, kept by the app shell so the run goes on while the view is closed (DUPLICATES-004). */
	duplicates: DuplicatesRun
	/** The library roots; a scan needs one (DUPLICATES-004.3). */
	roots?: readonly string[]
	imageUrl: (file: DuplicateFile) => string
}>(), {
	roots: () => [],
})

const emit = defineEmits<{
	/** Closes the view and goes back to the cull; the run goes on. */
	back: []
}>()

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
					<ul v-if="shown.length > 0" class="duplicates__groups" :aria-label="t('honeycomb', 'Groups')">
						<DuplicateGroupRow
							v-for="group in shown"
							:key="group.id"
							:group="group"
							:imageUrl="props.imageUrl" />
					</ul>
					<p v-else class="duplicates__empty">
						{{ t('honeycomb', 'No copies found.') }}
					</p>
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

.duplicates__groups {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
}
</style>
