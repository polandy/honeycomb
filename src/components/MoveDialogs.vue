<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { MoveMissing, MoveStep } from '../logic/move-steps.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import MoveConfirm from './MoveConfirm.vue'
import MoveDestination from './MoveDestination.vue'
import MoveFileNames from './MoveFileNames.vue'
import RunProgress from './RunProgress.vue'
import TrashFileList from './TrashFileList.vue'
import { createFolder as apiCreateFolder, listFolders as apiListFolders } from '../api/index.ts'
import { imageUrl as apiImageUrl } from '../api/listing.ts'
import { moveFailureReason } from '../move/move-text.ts'
import { keyOrigin } from '../shared/dialog-keys.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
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
const pictures = computed(() => flow.pictures.value?.length ?? 0)
const STEPS: readonly { step: MoveStep, label: () => string }[] = [
	{ step: 1, label: () => t('honeycomb', 'Destination') },
	{ step: 2, label: () => t('honeycomb', 'New names') },
	{ step: 3, label: () => t('honeycomb', 'Confirm') },
]
const confirmLabel = computed(() => {
	if (flow.busy.value) {
		return t('honeycomb', 'Moving…')
	}
	if (flow.step.value === 1) {
		return t('honeycomb', 'Next: new names')
	}
	if (flow.step.value === 2) {
		return t('honeycomb', 'Next: confirm')
	}
	return n('honeycomb', 'Move {count} file', 'Move {count} files', flow.counts.value.files, { count: formatNumber(flow.counts.value.files) }, PLAIN_TEXT)
})
/** Move stays enabled to name what is missing; only a plan that sends nothing, a probe or a send disable it (MOVE-004.27). */
const confirmBlocked = computed(() => {
	if (flow.busy.value) {
		return t('honeycomb', 'Still running')
	}
	if (flow.step.value === 3 && flow.probing.value) {
		return t('honeycomb', 'Checking the target…')
	}
	return flow.step.value === 3 && flow.plan.value !== null && flow.counts.value.files === 0 ? t('honeycomb', 'No file to move') : null
})
/** What the move still lacks, said after Next or Move was pressed. */
const MISSING_TEXT: Record<MoveMissing, () => string> = {
	target: () => t('honeycomb', 'Choose a folder first.'),
	job: () => t('honeycomb', 'Enter a job code first.'),
	folder: () => t('honeycomb', 'Fix the folder pattern first.'),
	file: () => t('honeycomb', 'Fix the file name pattern first.'),
}
const unkept = computed(() => flow.warning.value?.length ?? 0)
const reportRows = computed(() => (flow.report.value?.failed ?? []).map(({ file, result }) => ({ file, reason: moveFailureReason(result) })))
const reportStats = computed(() => {
	const moved = flow.report.value?.moved.length ?? 0
	return [
		{ value: formatNumber(moved), label: n('honeycomb', 'file moved', 'files moved', moved) },
		{ value: formatNumber(reportRows.value.length), label: t('honeycomb', 'failed') },
	]
})

/** Next goes on a step, Move sends on the last one. */
function onConfirm() {
	if (flow.step.value < 3) {
		flow.next()
	} else {
		fireAndLog(flow.confirm(), 'Could not confirm the move')
	}
}

/** `1`–`9` choose a recent folder and `Enter` goes on while the dialog has the focus; a field or button keeps its own keys (MOVE-005.4). */
function onKey(event: KeyboardEvent) {
	const { typing, pressing } = keyOrigin(event)
	if (flow.busy.value || event.defaultPrevented || typing || event.ctrlKey || event.metaKey || event.altKey) {
		return
	}
	if (/^[1-9]$/.test(event.key) && flow.step.value === 1) {
		flow.chooseKey(Number(event.key))
		event.preventDefault()
	} else if (event.key === 'Enter' && !pressing) {
		onConfirm()
		event.preventDefault()
	}
}
</script>

<template>
	<ConfirmDialog
		v-if="flow.pictures.value !== null"
		:title="n('honeycomb', 'Move {count} photo', 'Move {count} photos', pictures, { count: formatNumber(pictures) }, PLAIN_TEXT)"
		:confirmLabel="confirmLabel"
		:confirmBlocked="confirmBlocked"
		:container="props.container"
		:back="flow.step.value > 1 && !flow.busy.value"
		:cancel="!flow.busy.value"
		wide
		@back="flow.back()"
		@cancel="flow.close()"
		@confirm="onConfirm()">
		<template v-if="flow.state.value !== null" #actions>
			<RunProgress
				class="move-run"
				:label="t('honeycomb', 'Moving photos')"
				:state="flow.state.value"
				:done="flow.progress.value?.done ?? 0"
				:total="flow.progress.value?.total ?? null"
				unit="photos"
				:text="flow.runText.value"
				stoppable
				@stop="flow.stop()" />
			<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Run in background'))" @click="flow.background()">
				{{ t('honeycomb', 'Run in background') }}
			</NcButton>
		</template>
		<div class="move-dialog" @keydown="onKey">
			<p v-if="flow.busy.value" class="move-sending">
				{{ t('honeycomb', 'Closing or reloading the window asks first while the move runs.') }}
			</p>
			<template v-else>
				<nav class="move-steps" :aria-label="t('honeycomb', 'Steps')">
					<button
						v-for="each in STEPS"
						:key="each.step"
						type="button"
						class="move-steps__step"
						:aria-current="flow.step.value === each.step ? 'step' : undefined"
						v-bind="tip(each.label())"
						@click="flow.go(each.step)">
						<span class="move-steps__number">{{ each.step }}</span>{{ each.label() }}
					</button>
				</nav>
				<p v-if="flow.notice.value !== null" class="move-dialog__missing" role="alert">
					{{ MISSING_TEXT[flow.notice.value]() }}
				</p>
				<MoveDestination
					v-if="flow.step.value === 1"
					:flow="flow"
					:folderSet="props.folderSet"
					:listFolders="props.listFolders"
					:createFolder="props.createFolder" />
				<MoveFileNames
					v-else-if="flow.step.value === 2"
					:flow="flow"
					:folderSet="props.folderSet"
					:imageUrl="props.imageUrl" />
				<MoveConfirm v-else :flow="flow" />
			</template>
		</div>
	</ConfirmDialog>
	<ConfirmDialog
		v-else-if="flow.warning.value !== null"
		:title="props.permanentDelete
			? n('honeycomb', '{count} file will be replaced permanently', '{count} files will be replaced permanently', unkept, { count: formatNumber(unkept) }, PLAIN_TEXT)
			: n('honeycomb', '{count} file cannot be replaced', '{count} files cannot be replaced', unkept, { count: formatNumber(unkept) }, PLAIN_TEXT)"
		:confirmLabel="!props.permanentDelete ? t('honeycomb', 'Close') : flow.busy.value ? t('honeycomb', 'Replacing permanently…') : t('honeycomb', 'Replace permanently')"
		:confirmBlocked="flow.busy.value ? t('honeycomb', 'Still running') : null"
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
		<template #actions>
			<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Retry'))" @click="fireAndLog(flow.retry(), 'Could not move the failed files again')">
				{{ t('honeycomb', 'Retry') }}
			</NcButton>
		</template>
		<DeleteStats :stats="reportStats" />
		<TrashFileList :rows="reportRows" :folderSet="props.folderSet" :label="t('honeycomb', 'Files that failed')" />
		<p>{{ t('honeycomb', 'The failed files stay where they were and in the grid.') }}</p>
	</ConfirmDialog>
</template>

<style scoped src="./move-dialogs.css" />

<style>
.move-run {
	flex: 1;
	min-width: 0;
}

/* Unscoped: the panel is teleported out of this component; on a phone the move dialog is a full-height sheet (MOVE-004.24). */
@media only screen and (max-width: 520px) {
	.modal-panel--sheet.modal-mask:has(.move-dialog) .modal-wrapper .modal-container {
		height: calc(100% - 24px - env(safe-area-inset-top, 0px));
	}

	.modal-panel--sheet.modal-mask:has(.move-dialog) .dialog__actions button {
		min-height: 44px;
	}
}
</style>
