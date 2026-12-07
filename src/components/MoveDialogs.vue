<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import FolderTree from './FolderTree.vue'
import MoveJobCode from './MoveJobCode.vue'
import MoveNewNames from './MoveNewNames.vue'
import MoveStep from './MoveStep.vue'
import MoveTemplate from './MoveTemplate.vue'
import NewFolder from './NewFolder.vue'
import TrashFileList from './TrashFileList.vue'
import { createFolder as apiCreateFolder, listFolders as apiListFolders } from '../api/index.ts'
import { imageUrl as apiImageUrl } from '../api/listing.ts'
import { joinPath } from '../logic/move-plan.ts'
import { folderName, parentName } from '../logic/move-targets.ts'
import { renderedPath } from '../logic/name-template/render.ts'
import { moveFailureReason } from '../move/move-text.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { unkeptReason } from '../trash/trash-text.ts'

const props = withDefaults(defineProps<{
	flow: MoveFlow
	folderSet: FolderSet
	listFolders?: (path: string) => Promise<Folder[]>
	createFolder?: (parent: string, name: string) => Promise<{ name: string, path: string }>
	imageUrl?: ImageUrlFor
	/** Where the dialogs open, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
	/** Whether the replace for good may be offered; true unless an admin turned it off. */
	permanentDelete?: boolean
}>(), {
	listFolders: apiListFolders,
	createFolder: apiCreateFolder,
	imageUrl: apiImageUrl,
	container: undefined,
	permanentDelete: true,
})

const flow = props.flow
const browsed = ref<string | null>(null)
const tree = useTemplateRef('tree')
const pictures = computed(() => flow.pictures.value?.length ?? 0)
const confirmLabel = computed(() => (flow.plan.value === null
	? t('honeycomb', 'Move')
	: n('honeycomb', 'Move {count} file', 'Move {count} files', flow.counts.value.files, { count: formatNumber(flow.counts.value.files) }, PLAIN_TEXT)))
const crumbs = computed(() => browsed.value?.split('/').filter((part) => part !== '').join(' › ') ?? '')
const firstFile = computed(() => flow.named.value[0]?.candidate.rendered[0] ?? null)
/** What the move still lacks, said after Move was pressed. */
const MISSING_TEXT = {
	template: () => t('honeycomb', 'Fix the name template first.'),
	target: () => t('honeycomb', 'Choose a folder first.'),
	job: () => t('honeycomb', 'Enter a job code first.'),
}
const missingText = computed(() => (props.flow.attempted.value && props.flow.missing.value !== null ? MISSING_TEXT[props.flow.missing.value]() : null))
/** Why New names lists nothing yet, null once there is a plan. */
const waiting = computed(() => {
	if (flow.template.template.value === null) {
		return t('honeycomb', 'Fix the name template to see the new names.')
	}
	if (flow.target.value === null) {
		return t('honeycomb', 'Choose a folder to see the new names.')
	}
	if (!flow.job.ready.value) {
		return t('honeycomb', 'Enter a job code to see the new names.')
	}
	return flow.plan.value === null ? t('honeycomb', 'Checking the target folder…') : null
})
const unkept = computed(() => flow.warning.value?.length ?? 0)
const reportRows = computed(() => (flow.report.value?.failed ?? []).map(({ file, result }) => ({ file, reason: moveFailureReason(result) })))
const reportStats = computed(() => {
	const moved = flow.report.value?.moved.length ?? 0
	return [
		{ value: formatNumber(moved), label: n('honeycomb', 'file moved', 'files moved', moved) },
		{ value: formatNumber(reportRows.value.length), label: t('honeycomb', 'failed') },
	]
})

/** Lists the folder just created and chooses it as the target. */
async function onCreated({ parent, path }: { parent: string, path: string }) {
	await tree.value?.reveal(parent)
	browsed.value = path
}

watch(flow.browsing, () => {
	browsed.value = null
})

/** `1`–`9` choose a chip and `Enter` moves while the move dialog is in front; a button keeps its own `Enter`. */
function onKey(event: KeyboardEvent) {
	const element = event.target instanceof HTMLElement ? event.target : null
	const typing = element !== null && element.closest('input, textarea, select, [contenteditable]') !== null
	const pressing = element !== null && element.closest('button, a') !== null
	if (flow.pictures.value === null || flow.browsing.value || event.defaultPrevented || typing || event.ctrlKey || event.metaKey || event.altKey) {
		return
	}
	if (/^[1-9]$/.test(event.key)) {
		flow.chooseKey(Number(event.key))
		event.preventDefault()
	} else if (event.key === 'Enter' && !pressing) {
		fireAndLog(flow.confirm(), 'Could not confirm the move')
		event.preventDefault()
	}
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
	<ConfirmDialog
		v-if="flow.pictures.value !== null && flow.browsing.value"
		:title="t('honeycomb', 'Choose the target folder')"
		:confirmLabel="browsed === null ? t('honeycomb', 'Choose') : t('honeycomb', 'Choose {folder}', { folder: folderName(browsed) }, undefined, PLAIN_TEXT)"
		:confirmDisabled="browsed === null"
		:container="props.container"
		back
		cancel
		@back="flow.browsing.value = false"
		@cancel="flow.close()"
		@confirm="flow.choose(browsed!)">
		<NewFolder :parent="browsed ?? ''" :create="props.createFolder" @created="fireAndLog(onCreated($event), 'Could not show the new folder')" />
		<FolderTree
			ref="tree"
			:ticked="browsed === null ? [] : [browsed]"
			:listFolders="props.listFolders"
			single
			:blocked="props.folderSet.paths"
			@toggle="browsed = $event" />
		<p class="move-picker__footer">
			<template v-if="browsed === null">
				{{ t('honeycomb', 'No folder chosen yet') }}
			</template>
			<template v-else>
				<span class="move-picker__crumbs" translate="no">{{ crumbs }}</span>
				<span v-if="firstFile !== null" class="move-picker__lands">{{ t('honeycomb', 'First photo lands in {path}', { path: joinPath(browsed, renderedPath(firstFile, null)) }, undefined, PLAIN_TEXT) }}</span>
			</template>
		</p>
	</ConfirmDialog>
	<ConfirmDialog
		v-else-if="flow.pictures.value !== null"
		:title="n('honeycomb', 'Move {count} photo', 'Move {count} photos', pictures, { count: formatNumber(pictures) }, PLAIN_TEXT)"
		:confirmLabel="confirmLabel"
		:progress="flow.progress.value"
		:confirmDisabled="!flow.ready.value && flow.missing.value === null"
		:container="props.container"
		cancel
		wide
		@cancel="flow.close()"
		@confirm="flow.confirm()">
		<div class="move-dialog">
			<div class="move-dialog__inputs">
				<MoveStep :number="1" :title="t('honeycomb', 'To')">
					<div class="move-dialog__to" role="group" :aria-label="t('honeycomb', 'To')">
						<button
							v-for="chip in flow.chips.value"
							:key="chip.path"
							type="button"
							class="move-dialog__chip"
							:aria-pressed="flow.target.value === chip.path"
							@click="flow.choose(chip.path)">
							<kbd>{{ chip.key }}</kbd>{{ chip.favourite ? '★ ' : '' }}{{ folderName(chip.path) }}<small>{{ parentName(chip.path) }}</small>
						</button>
						<button type="button" class="move-dialog__browse" @click="flow.browsing.value = true">
							{{ t('honeycomb', 'Browse…') }}
						</button>
					</div>
					<p v-if="flow.target.value === null" class="move-dialog__hint">
						{{ t('honeycomb', 'Tap a folder or press 1–9. Favourites (★) first, then recent folders.') }}
					</p>
					<p v-else class="move-dialog__target">
						{{ t('honeycomb', 'Moving to {target}', { target: flow.target.value }, undefined, PLAIN_TEXT) }}
						<button
							type="button"
							class="move-dialog__favourite"
							:aria-pressed="flow.favourite.value"
							@click="flow.toggleFavourite()">
							{{ flow.favourite.value ? t('honeycomb', '★ Favourite') : t('honeycomb', '☆ Add to favourites') }}
						</button>
					</p>
				</MoveStep>
				<MoveStep :number="2" :title="t('honeycomb', 'Job code')">
					<MoveJobCode :flow="flow" />
				</MoveStep>
				<MoveStep :number="3" :title="t('honeycomb', 'Name template')">
					<MoveTemplate :flow="flow" />
				</MoveStep>
			</div>
			<p v-if="missingText !== null" class="move-dialog__missing" role="alert">
				{{ missingText }}
			</p>
			<div class="move-dialog__names">
				<MoveStep :number="4" :title="t('honeycomb', 'New names')">
					<p v-if="waiting !== null" class="new-names__empty">
						{{ waiting }}
					</p>
					<MoveNewNames
						v-else
						:flow="flow"
						:target="flow.target.value!"
						:plan="flow.plan.value!"
						:folderSet="props.folderSet"
						:imageUrl="props.imageUrl" />
				</MoveStep>
			</div>
		</div>
	</ConfirmDialog>
	<ConfirmDialog
		v-else-if="flow.warning.value !== null"
		:title="props.permanentDelete
			? n('honeycomb', '{count} file will be replaced permanently', '{count} files will be replaced permanently', unkept, { count: formatNumber(unkept) }, PLAIN_TEXT)
			: n('honeycomb', '{count} file cannot be replaced', '{count} files cannot be replaced', unkept, { count: formatNumber(unkept) }, PLAIN_TEXT)"
		:confirmLabel="!props.permanentDelete ? t('honeycomb', 'Close') : flow.busy.value ? t('honeycomb', 'Replacing permanently…') : t('honeycomb', 'Replace permanently')"
		:confirmDisabled="flow.busy.value"
		:progress="flow.progress.value"
		:container="props.container"
		:cancel="props.permanentDelete"
		:danger="props.permanentDelete"
		:focusCancel="props.permanentDelete"
		wide
		@cancel="flow.cancelWarning()"
		@confirm="props.permanentDelete ? flow.replacePermanently() : flow.cancelWarning()">
		<p v-if="props.permanentDelete">
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files. Replaced, they cannot be restored, and Undo does not bring them back.') }}
		</p>
		<p v-else>
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files.') }} {{ t('honeycomb', 'Permanent deletion is turned off by the administrator.') }}
		</p>
		<ul class="move-dialog__unkept" :aria-label="t('honeycomb', 'Files to replace permanently')">
			<li v-for="{ replace, result } in flow.warning.value" :key="replace.fileId">
				{{ replace.path }} <small>{{ unkeptReason(result) }}</small>
			</li>
		</ul>
	</ConfirmDialog>
	<ConfirmDialog
		v-else-if="flow.report.value !== null"
		:title="t('honeycomb', 'Move finished with errors')"
		:confirmLabel="t('honeycomb', 'Close')"
		:container="props.container"
		wide
		@confirm="flow.closeReport()">
		<DeleteStats :stats="reportStats" />
		<TrashFileList :rows="reportRows" :folderSet="props.folderSet" :label="t('honeycomb', 'Files that failed')" />
		<p>{{ t('honeycomb', 'The failed files stay where they were and in the grid.') }}</p>
	</ConfirmDialog>
</template>

<style scoped src="./move-dialogs.css" />
