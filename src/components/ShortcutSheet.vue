<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { KeymapGroup } from '../logic/hotkeys.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from './ModalPanel.vue'
import { formatCaps, KEYMAP } from '../logic/hotkeys.ts'
import { isMac } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The element the dialog opens in; the loupe's while it is open, as it lies above the page. */
	container?: string | undefined
	/** The key map's entries the source does not offer (IMMICH-002.17). */
	hidden?: ReadonlySet<string> | undefined
}>()

const emit = defineEmits<{
	close: []
}>()

const GROUPS: Record<KeymapGroup, string> = {
	flags: t('honeycomb', 'Flags'),
	rating: t('honeycomb', 'Rating, colour label, Keep RAW'),
	views: t('honeycomb', 'Views and photos'),
	edit: t('honeycomb', 'Edit'),
	filter: t('honeycomb', 'Filter and selection'),
	undo: t('honeycomb', 'Undo, delete and help'),
	vi: t('honeycomb', 'Vi keys (Settings › Keyboard)'),
}

const LABELS: Readonly<Record<string, string>> = {
	pick: t('honeycomb', 'Pick (again: unflag)'),
	reject: t('honeycomb', 'Reject (again: unflag)'),
	unflag: t('honeycomb', 'Unflag'),
	'flag-next': t('honeycomb', 'Reject or unflag and go to the next photo'),
	'auto-advance': t('honeycomb', 'On: every flag, rating or label key also goes to the next photo'),
	'toggle-pick': t('honeycomb', 'Toggle pick'),
	'flag-buttons': t('honeycomb', 'Show or hide the flag buttons'),
	'pick-rest': t('honeycomb', 'Series: pick this, reject the rest'),
	rating: t('honeycomb', 'Set rating'),
	'rating-next': t('honeycomb', 'Set rating and go to the next photo'),
	'star-down': t('honeycomb', 'One star down'),
	'star-up': t('honeycomb', 'One star up'),
	'colour-label': t('honeycomb', 'Label red / yellow / green / blue (toggle)'),
	'keep-raw': t('honeycomb', 'Keep RAW (toggle)'),
	tag: t('honeycomb', 'Tag entry: add or remove tags'),
	arrows: t('honeycomb', 'Grid and series compare: move focus. Loupe: switch photo'),
	'first-last': t('honeycomb', 'First photo, last photo'),
	'rotate-left': t('honeycomb', 'Loupe: rotate left'),
	'rotate-right': t('honeycomb', 'Loupe: rotate right'),
	'series-jump': t('honeycomb', 'Grid: previous series, next series'),
	'previous-folder': t('honeycomb', 'Previous folder'),
	'next-folder': t('honeycomb', 'Next folder'),
	'done-next-folder': t('honeycomb', 'Mark the folder done and open the next'),
	open: t('honeycomb', 'Open the loupe; series compare: view full screen'),
	grid: t('honeycomb', 'Grid'),
	loupe: t('honeycomb', 'Loupe'),
	compare: t('honeycomb', 'Compare series; loupe: the shown photo\'s series'),
	lookalikes: t('honeycomb', 'Loupe: the copies and similar photos of the shown photo'),
	'toggle-view': t('honeycomb', 'Grid and loupe: switch between the Browse and the Cull view'),
	'space-next': t('honeycomb', 'Loupe: next photo, previous photo'),
	zoom: t('honeycomb', 'Loupe: fit / 100 %'),
	'zoom-in': t('honeycomb', 'Zoom in'),
	'zoom-out': t('honeycomb', 'Zoom out'),
	fullscreen: t('honeycomb', 'Fullscreen'),
	header: t('honeycomb', 'Show or hide the header (loupe: the controls)'),
	info: t('honeycomb', 'Show or hide the info panel'),
	'info-overlay': t('honeycomb', 'Loupe and Edit: show the histogram, the details or neither over the photo'),
	'file-names': t('honeycomb', 'Grid: show or hide the file names'),
	close: t('honeycomb', 'Close loupe / dialog / selection / hint'),
	edit: t('honeycomb', 'Loupe: open Edit'),
	export: t('honeycomb', 'Loupe and Edit: export a copy'),
	'copy-settings': t('honeycomb', 'Loupe and Edit: choose settings to copy'),
	'paste-settings': t('honeycomb', 'Loupe and Edit: paste the copied settings'),
	'edit-auto': t('honeycomb', 'Edit: Auto'),
	'edit-before': t('honeycomb', 'Edit: hold for Before'),
	'edit-step': t('honeycomb', 'Edit: save and go to the previous or next photo; on a slider: change its value'),
	'edit-zoom': t('honeycomb', 'Edit: fit / 100 %'),
	'edit-done': t('honeycomb', 'Edit: save and go back to the loupe'),
	search: t('honeycomb', 'Search'),
	'filter-bar': t('honeycomb', 'Show or hide the filter bar'),
	'filters-off': t('honeycomb', 'Filters off / on'),
	'select-all': t('honeycomb', 'Select all (filtered)'),
	'select-none': t('honeycomb', 'Select none'),
	undo: t('honeycomb', 'Undo'),
	redo: t('honeycomb', 'Redo'),
	delete: t('honeycomb', 'Delete summary for the selection or focused tile'),
	'review-rejects': t('honeycomb', 'Review rejects'),
	move: t('honeycomb', 'Move dialog for the selection or focused tile'),
	copy: t('honeycomb', 'Copy dialog for the selection or focused tile: copy to any folder of your files'),
	download: t('honeycomb', 'Download the photo, the selection or the focused tile'),
	shortcuts: t('honeycomb', 'This sheet'),
	'vi-sideways': t('honeycomb', 'Previous photo, next photo'),
	'vi-rows': t('honeycomb', 'Grid and series compare: one row down, one row up. Loupe: next photo, previous photo'),
	'vi-first': t('honeycomb', 'First photo'),
	'vi-last': t('honeycomb', 'Last photo'),
	'vi-grid': t('honeycomb', 'Back to the grid (g starts g g)'),
}

const mac = isMac()
const sections = (Object.keys(GROUPS) as KeymapGroup[]).map((group) => ({
	group,
	name: GROUPS[group],
	rows: KEYMAP.filter((entry) => entry.group === group && props.hidden?.has(entry.id) !== true).map((entry) => ({
		id: entry.id,
		caps: entry.caps.map((caps) => formatCaps(caps, mac)),
		range: entry.range === true,
		label: LABELS[entry.id],
	})),
})).filter(({ rows }) => rows.length > 0)
</script>

<template>
	<ModalPanel
		:title="t('honeycomb', 'Keyboard shortcuts')"
		:container="props.container"
		size="normal"
		@close="emit('close')">
		<p class="shortcut-sheet__intro">
			{{ t('honeycomb', 'The Lightroom Classic keys, the same on every screen. They act on the selection or focused tile in the grid, and on the shown photo in the loupe.') }}
		</p>
		<table class="shortcut-sheet__table">
			<tbody v-for="section in sections" :key="section.group">
				<tr>
					<th class="shortcut-sheet__group" scope="rowgroup" colspan="2">
						{{ section.name }}
					</th>
				</tr>
				<tr v-for="row in section.rows" :key="row.id">
					<td class="shortcut-sheet__caps">
						<template v-for="(cap, at) in row.caps" :key="cap">
							<template v-if="at > 0">
								{{ row.range ? ' – ' : ' ' }}
							</template>
							<kbd>{{ cap }}</kbd>
						</template>
					</td>
					<td>{{ row.label }}</td>
				</tr>
			</tbody>
		</table>
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="emit('close')">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.shortcut-sheet__intro {
	margin-top: 0;
	color: var(--color-text-maxcontrast);
}

.shortcut-sheet__table {
	border-collapse: collapse;
}

.shortcut-sheet__group {
	padding: 14px 0 4px;
	font-weight: bold;
	text-align: start;
}

.shortcut-sheet__table td {
	padding: 2px 8px 2px 0;
	vertical-align: top;
}

.shortcut-sheet__caps {
	white-space: nowrap;
}

kbd {
	padding: 0 4px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-small, 4px);
	background-color: var(--color-background-hover);
	font-family: inherit;
}
</style>
