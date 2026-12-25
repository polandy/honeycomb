<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibraryRawsFlow } from '../trash/library-raws-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { keepsRaw, rawSummary } from '../logic/library-raws.ts'
import { formatFileSize, formatNumber, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { rawsLeftOutText } from '../trash/raws-text.ts'

const props = defineProps<{
	flow: LibraryRawsFlow
}>()

/** Each folder of the scope with its RAWs, their size and its photos marked *Keep RAW*, the read-only and shared ones without a checkbox (DELETE-006.7). */
const rows = computed(() => {
	const toggled = props.flow.toggled.value
	return props.flow.table.value.map(({ folder, why }) => {
		const summary = rawSummary([folder], toggled)
		return {
			folder,
			why,
			name: folder.path.slice(folder.path.lastIndexOf('/') + 1),
			photos: summary.photos,
			bytes: summary.bytes,
			kept: folder.pictures.filter((picture) => keepsRaw(picture, toggled)).length,
		}
	})
})
</script>

<template>
	<div class="raws-table">
		<h3>{{ t('honeycomb', 'Choose the folders') }}</h3>
		<table>
			<thead>
				<tr>
					<th scope="col">
						{{ t('honeycomb', 'Folder') }}
					</th>
					<th scope="col">
						{{ t('honeycomb', 'RAWs') }}
					</th>
					<th scope="col">
						{{ t('honeycomb', 'Size') }}
					</th>
					<th scope="col">
						{{ t('honeycomb', 'Keep RAW') }}
					</th>
					<th scope="col">
						<span class="hidden-visually">{{ t('honeycomb', 'Review') }}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in rows" :key="row.folder.fileId" class="raws-table__row">
					<td>
						<NcCheckboxRadioSwitch
							v-if="row.why === null"
							:modelValue="!props.flow.unchecked.value.has(row.folder.fileId)"
							v-bind="tip(row.name)"
							@update:modelValue="props.flow.toggleFolder(row.folder.fileId)">
							<span translate="no">{{ row.name }}</span>
						</NcCheckboxRadioSwitch>
						<span v-else>
							<span translate="no">{{ row.name }}</span> ({{ rawsLeftOutText(row.why) }})
						</span>
					</td>
					<td>{{ formatNumber(row.photos) }}</td>
					<td>{{ formatFileSize(row.bytes) }}</td>
					<td>{{ formatNumber(row.kept) }}</td>
					<td>
						<NcButton
							v-if="row.why === null"
							variant="tertiary"
							:aria-label="t('honeycomb', 'Review {name}…', { name: row.name }, undefined, PLAIN_TEXT)"
							v-bind="tip(t('honeycomb', 'Review {name}…', { name: row.name }, undefined, PLAIN_TEXT))"
							@click="props.flow.review(row.folder.fileId)">
							{{ t('honeycomb', 'Review…') }}
						</NcButton>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<style scoped>
.raws-table table {
	width: 100%;
	border-collapse: collapse;
}

.raws-table th,
.raws-table td {
	padding: var(--default-grid-baseline);
	text-align: start;
	border-bottom: 1px solid var(--color-border);
}
</style>
