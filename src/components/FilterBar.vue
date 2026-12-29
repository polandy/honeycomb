<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { Tag } from '../logic/tag.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import RatingFilter from './RatingFilter.vue'
import TagFilter from './TagFilter.vue'
import { COLOUR_LABEL_SWATCHES, colourLabelName } from '../cull/colour-labels.ts'
import { folderLabel } from '../logic/cull.ts'
import { COLOUR_LABELS } from '../logic/decision.ts'
import { activeFilterCount, DEFAULT_FILTERS, EDITED, toggleChip } from '../logic/picture-filter.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	filters: Filters
	/** The folders of the cull's pictures, in name order. */
	folders: readonly string[]
	/** The folder set the folder chips are named within; without one a chip shows the whole path. */
	folderSet?: FolderSet | undefined
	shown: number
	total: number
	/** The tags the tag filter offers. */
	known: readonly Tag[]
	/** Whether the sidecars the rating filter reads are not all read yet (XMP-003.55). */
	ratingsLoading?: boolean
	/** The filters *Clear* returns to: the view's preset (BROWSE-002). */
	defaults?: Filters
	/** Whether the photos carry no EXIF, so no group asks for it (SEARCH-003.21). */
	withoutExif?: boolean
}>()

const emit = defineEmits<{
	'update:filters': [filters: Filters]
}>()

const clearTo = computed(() => props.defaults ?? DEFAULT_FILTERS)

/** The filter groups that select several chips by value. */
type ChipGroup = 'colourLabels' | 'pairings' | 'keepRaw' | 'folders' | 'hints' | typeof EDITED

const textGroups = computed(() => {
	const groups: { group: ChipGroup, label: string, chips: { value: string, label: string }[] }[] = [
		{ group: 'pairings', label: t('honeycomb', 'Pairing'), chips: [
			{ value: 'pair', label: t('honeycomb', 'Pairs') },
			{ value: 'rendered-only', label: t('honeycomb', 'JPEG only') },
			{ value: 'raw-only', label: t('honeycomb', 'RAW only') },
		] },
		{ group: 'keepRaw', label: t('honeycomb', 'Keep RAW'), chips: [
			{ value: 'marked', label: t('honeycomb', 'Marked') },
			{ value: 'not-marked', label: t('honeycomb', 'Not marked') },
		] },
		...(props.withoutExif
			? []
			: [{ group: 'hints' as const, label: t('honeycomb', 'Hints'), chips: [{ value: 'shake-risk', label: t('honeycomb', 'Shake risk') }] }]),
		{ group: EDITED, label: t('honeycomb', 'Edit'), chips: [
			{ value: EDITED, label: t('honeycomb', 'Edited') },
		] },
	]
	if (props.folders.length > 1) {
		const set = props.folderSet
		const chips = props.folders.map((folder) => ({ value: folder, label: set === undefined ? folder : folderLabel(folder, set) }))
		groups.push({ group: 'folders', label: t('honeycomb', 'Folder'), chips })
	}
	return groups
})

/** Emits the filters with the changes applied. */
function update(changes: Partial<Filters>) {
	emit('update:filters', { ...props.filters, ...changes })
}

/** Whether the chip of the group is pressed. */
function pressed(group: ChipGroup, value: string): boolean {
	return (props.filters[group] as ReadonlySet<string>).has(value)
}

/** Switches the chip of the group. */
function toggle(group: ChipGroup, value: string) {
	update({ [group]: toggleChip(props.filters[group] as ReadonlySet<string>, value) })
}
</script>

<template>
	<div class="filter-bar">
		<RatingFilter
			:rating="props.filters.rating"
			:loading="props.ratingsLoading ?? false"
			:comparison="props.filters.comparison"
			@update="update" />
		<div class="filter-bar__group" role="group" :aria-label="t('honeycomb', 'Colour')">
			<span class="filter-bar__label" aria-hidden="true">{{ t('honeycomb', 'Colour') }}</span>
			<div class="filter-bar__chips">
				<button
					v-for="label in COLOUR_LABELS"
					:key="label"
					type="button"
					class="filter-bar__chip filter-bar__swatch"
					:aria-label="colourLabelName(label)"
					v-bind="tip(colourLabelName(label))"
					:aria-pressed="pressed('colourLabels', label)"
					@click="toggle('colourLabels', label)">
					<span class="filter-bar__dot" :style="{ background: COLOUR_LABEL_SWATCHES[label] }" />
				</button>
			</div>
		</div>
		<div
			v-for="group in textGroups"
			:key="group.group"
			class="filter-bar__group"
			role="group"
			:aria-label="group.label">
			<span class="filter-bar__label" aria-hidden="true">{{ group.label }}</span>
			<div class="filter-bar__chips">
				<button
					v-for="chip in group.chips"
					:key="chip.value"
					type="button"
					class="filter-bar__chip"
					:aria-pressed="pressed(group.group, chip.value)"
					v-bind="tip(chip.label)"
					@click="toggle(group.group, chip.value)">
					{{ chip.label }}
				</button>
			</div>
		</div>
		<TagFilter :tags="props.filters.tags" :known="props.known" @update:tags="update({ tags: $event })" />
		<div class="filter-bar__end">
			<span class="filter-bar__hint">{{ t('honeycomb', 'Within a group: any. Across groups: all.') }}</span>
			<span class="filter-bar__count">
				{{ t('honeycomb', '{shown} of {total}', { shown: formatNumber(props.shown), total: formatNumber(props.total) }) }}
			</span>
			<NcButton variant="tertiary" v-bind="blockedTip(t('honeycomb', 'Clear filters'), activeFilterCount(props.filters, clearTo.flags) === 0 ? t('honeycomb', 'No filter is set') : null)" @click="emit('update:filters', clearTo)">
				{{ t('honeycomb', 'Clear filters') }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped src="./filter-bar.css" />
