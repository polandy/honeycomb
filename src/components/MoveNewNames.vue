<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { PlannedPicture } from '../logic/move-plan.ts'
import type { NewNamesFilter } from '../logic/new-names.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed, ref, watch } from 'vue'
import ConflictChoiceGroup from './ConflictChoiceGroup.vue'
import NewNameRow from './NewNameRow.vue'
import { joinPath } from '../logic/move-plan.ts'
import { NEW_NAMES_PAGE, newNameCounts, newNameGroups } from '../logic/new-names.ts'
import { moveNote } from '../move/move-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
	/** The chosen target folder. */
	target: string
	plan: readonly PlannedPicture[]
	folderSet: FolderSet
	imageUrl: ImageUrlFor
}>()

const FILTERS: readonly NewNamesFilter[] = ['all', 'conflicts', 'not-moved']

const filter = props.flow.filter
const pages = ref(1)

/** Each picture with its plan and target folder, both null when it would leave its storage. */
const rows = computed(() => {
	let next = 0
	return props.flow.named.value.map((named) => {
		const planned = props.flow.leaving.value.has(named.picture) ? null : props.plan[next++]!
		return {
			named,
			planned,
			folder: planned === null ? null : joinPath(props.target, named.folder),
			conflict: planned?.inConflict ?? false,
			skipped: planned !== null && !planned.sent,
			files: named.candidate.files.length,
		}
	})
})
const counts = computed(() => newNameCounts(rows.value))
const listed = computed(() => newNameGroups(rows.value, filter.value, pages.value * NEW_NAMES_PAGE))
const more = computed(() => Math.min(listed.value.more, NEW_NAMES_PAGE))
const replacing = computed(() => props.plan.some((planned) => planned.sent && planned.files.some((file) => file.replace !== null)))

/** The filter chip's label. */
function filterLabel(each: NewNamesFilter): string {
	return { all: t('honeycomb', 'All'), conflicts: t('honeycomb', 'Conflicts'), 'not-moved': t('honeycomb', 'Not moved') }[each]
}

watch(filter, () => {
	pages.value = 1
})
</script>

<template>
	<div class="new-names">
		<div class="new-names__filters" role="group" :aria-label="t('honeycomb', 'Show')">
			<button
				v-for="each in FILTERS"
				:key="each"
				type="button"
				class="new-names__filter"
				:aria-pressed="filter === each"
				v-bind="tip(filterLabel(each))"
				@click="filter = each">
				{{ filterLabel(each) }}<span class="new-names__count">{{ formatNumber(counts[each]) }}</span>
			</button>
		</div>
		<div v-if="props.flow.counts.value.conflicts > 1" class="new-names__all">
			<span>{{ t('honeycomb', 'All conflicts:') }}</span>
			<ConflictChoiceGroup :choice="props.flow.allChoice.value" :label="t('honeycomb', 'All conflicts')" @choose="props.flow.setAll" />
		</div>
		<div class="new-names__columns" aria-hidden="true">
			<span>{{ t('honeycomb', 'Before') }}</span><span>{{ t('honeycomb', 'After') }}</span><span>{{ t('honeycomb', 'Status') }}</span>
		</div>
		<section
			v-for="group in listed.groups"
			:key="group.folder ?? ''"
			class="new-names__group"
			:class="{ 'new-names__group--not-moved': group.folder === null }">
			<h4 class="new-names__header">
				<span class="new-names__path" translate="no">{{ group.folder ?? t('honeycomb', 'Not moved') }}</span>
				<span class="new-names__size">{{ n('honeycomb', '{count} photo', '{count} photos', group.photos, { count: formatNumber(group.photos) }, PLAIN_TEXT) }} · {{ n('honeycomb', '{count} file', '{count} files', group.files, { count: formatNumber(group.files) }, PLAIN_TEXT) }}</span>
			</h4>
			<ul class="new-names__rows">
				<NewNameRow
					v-for="row in group.rows"
					:key="row.named.picture.folder + '/' + row.named.picture.baseName"
					:named="row.named"
					:planned="row.planned"
					:folderSet="props.folderSet"
					:imageUrl="props.imageUrl"
					@choose="props.flow.setChoice(row.named.picture, $event)" />
			</ul>
		</section>
		<button
			v-if="more > 0"
			type="button"
			class="new-names__more"
			v-bind="tip(n('honeycomb', 'Show {count} more', 'Show {count} more', more, { count: formatNumber(more) }, PLAIN_TEXT))"
			@click="pages++">
			{{ n('honeycomb', 'Show {count} more', 'Show {count} more', more, { count: formatNumber(more) }, PLAIN_TEXT) }}
		</button>
		<p class="new-names__note">
			{{ moveNote(replacing) }}
		</p>
	</div>
</template>

<style scoped>
.new-names__filters,
.new-names__all {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	margin-bottom: calc(var(--default-grid-baseline) * 2);
}

.new-names .new-names__filter {
	display: inline-flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(var(--default-grid-baseline) * 3);
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element, var(--border-radius-large));
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.new-names__filter[aria-pressed='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.new-names__columns {
	display: grid;
	grid-template-columns: 1fr 1fr auto;
	gap: calc(var(--default-grid-baseline) * 2);
	padding: 0 calc(var(--default-grid-baseline) * 2);
	color: var(--color-text-maxcontrast);
	font-size: 0.9em;
}

.new-names__count {
	opacity: 0.7;
}

.new-names__header {
	position: sticky;
	z-index: 1;
	top: 0;
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0;
	padding: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	background: var(--color-background-dark);
	font-size: 1em;
}

.new-names__path {
	font-family: var(--font-face-monospace, monospace);
	overflow-wrap: anywhere;
}

.new-names__size {
	color: var(--color-text-maxcontrast);
	font-weight: normal;
}

.new-names__group--not-moved .new-names__header {
	background: var(--color-error);
	color: var(--color-error-text, var(--color-main-text));
}

.new-names__group--not-moved .new-names__size {
	color: inherit;
}

.new-names__rows {
	margin: 0;
	padding: 0;
	list-style: none;
}

.new-names__more {
	margin-top: calc(var(--default-grid-baseline) * 2);
}

.new-names__note {
	margin-top: calc(var(--default-grid-baseline) * 3);
	color: var(--color-text-maxcontrast);
}
</style>
