<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ReadMerges } from '../duplicates/cleanup-job.ts'
import type { DuplicateRemoval } from '../logic/duplicates-cleanup.ts'
import type { KeeperMerge } from '../logic/duplicates-merge.ts'

import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { folderSumText, fromFolderText, keepersText, keptInText, stayText } from '../duplicates/cleanup-run-text.ts'
import { batchMergeText, confirmFacts, confirmLabel, confirmTitle, mergeText, notInSidecarsText, readingMergeText, unreadText } from '../duplicates/cleanup-text.ts'
import { batchTotals } from '../logic/duplicates-batch.ts'
import { mergeIsEmpty } from '../logic/duplicates-merge.ts'
import { folderSums, keptFolders } from '../logic/duplicates-review.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatFileSize, t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The removals asked about, one group, a batch or a pair's review (DUPLICATES-006.4, DUPLICATES-007.4, DUPLICATES-007.14). */
	removals: readonly DuplicateRemoval[]
	/** Reads what the merges would write from the copies' files. */
	readMerges: ReadMerges
	/** Whether picks and rejects are written to sidecars too. */
	writeFlagsToXmp?: boolean
	/** The groups of a pair's review that do not follow its rule; null for a group or a batch. */
	stay?: number | null
	/** Where the dialog opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
}>(), {
	writeFlagsToXmp: true,
	stay: null,
	container: undefined,
})

const emit = defineEmits<{
	cancel: []
	confirm: []
}>()

const totals = computed(() => batchTotals(props.removals))
/** Each removal's merge, null for one that could not be read; null as a whole while they are read. */
const merges = shallowRef<readonly (KeeperMerge | null)[] | null>(null)
let mounted = true
onMounted(() => fireAndLog((async () => {
	merges.value = await props.readMerges(props.removals, () => mounted)
})(), 'Reading the merges of the confirmation failed'))
onBeforeUnmount(() => {
	mounted = false
})

const readable = computed(() => (merges.value ?? []).filter((each) => each !== null))
const unread = computed(() => (merges.value ?? []).length - readable.value.length)
/** What the merge writes, of the groups that could be read; null when that is nothing and a group is unread. */
const merge = computed(() => {
	if (merges.value === null) {
		return readingMergeText()
	}
	if (unread.value > 0 && readable.value.every(mergeIsEmpty)) {
		return null
	}
	return props.removals.length === 1
		? mergeText(readable.value[0]!)
		: batchMergeText(readable.value.filter((each) => !mergeIsEmpty(each)).length, readable.value.length)
})
const flagsOnlyHere = computed(() => !props.writeFlagsToXmp && readable.value.some((each) => each.decision.flag !== undefined || each.decision.keepRaw !== undefined))
</script>

<template>
	<ConfirmDialog
		:title="confirmTitle(totals.copies)"
		:confirmLabel="confirmLabel(totals.copies)"
		:confirmBlocked="merges === null ? readingMergeText() : null"
		cancel
		danger
		focusCancel
		:container="props.container"
		@cancel="emit('cancel')"
		@confirm="merges !== null && emit('confirm')">
		<div class="duplicates-confirm" data-duplicate-confirm>
			<p>{{ t('honeycomb', 'Only the copies marked Remove go; the kept copy stays where it is.') }}</p>
			<table>
				<tbody>
					<tr v-for="fact in confirmFacts(totals.copies, totals.files, totals.bytes, totals.groups)" :key="fact.label">
						<td>{{ fact.label }}</td>
						<td>{{ fact.value }}</td>
					</tr>
				</tbody>
			</table>
			<table data-duplicate-confirm-folders>
				<tbody>
					<tr v-for="sum in folderSums(props.removals)" :key="sum.folder" data-confirm-from>
						<td>
							<span class="duplicates-confirm__path">{{ fromFolderText(sum.folder) }}</span>
							<span class="duplicates-confirm__muted">{{ folderSumText(sum) }}</span>
						</td>
						<td>{{ formatFileSize(sum.bytes) }}</td>
					</tr>
					<tr v-for="kept in keptFolders(props.removals)" :key="kept.folder" data-confirm-kept>
						<td><span class="duplicates-confirm__path">{{ keptInText(kept.folder) }}</span></td>
						<td>{{ keepersText(kept.keepers) }}</td>
					</tr>
				</tbody>
			</table>
			<p v-if="merge !== null" role="status" data-duplicate-merge>
				{{ merge }}
			</p>
			<p v-if="unread > 0" data-duplicate-unread>
				{{ unreadText(unread) }}
			</p>
			<p v-if="props.stay !== null && props.stay > 0" data-confirm-stay>
				{{ stayText(props.stay) }}
			</p>
			<p v-if="flagsOnlyHere">
				{{ notInSidecarsText() }}
			</p>
			<p>{{ t('honeycomb', 'Everything goes to the Nextcloud trash bin; nothing is deleted for good. You can restore all of it afterwards, also after a reload, under Recent cleanups. Sidecars leave with their photo.') }}</p>
		</div>
	</ConfirmDialog>
</template>

<style scoped>
.duplicates-confirm p {
	margin: 0 0 var(--default-grid-baseline);
}

.duplicates-confirm table {
	margin-bottom: var(--default-grid-baseline);
}

.duplicates-confirm table {
	width: 100%;
	table-layout: auto;
}

/* Nextcloud's server styles keep cells on one line; a long label must wrap so its value stays visible. */
.duplicates-confirm td {
	padding: 0 calc(2 * var(--default-grid-baseline)) 0 0;
	vertical-align: top;
	white-space: normal;
	overflow-wrap: anywhere;
}

.duplicates-confirm td:last-child {
	padding-inline-end: 0;
	text-align: end;
	white-space: nowrap;
}

.duplicates-confirm__path {
	display: block;
	overflow-wrap: anywhere;
}

.duplicates-confirm__muted {
	display: block;
	color: var(--color-text-maxcontrast);
}
</style>
