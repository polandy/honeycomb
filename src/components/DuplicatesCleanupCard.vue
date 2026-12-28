<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesCleanup } from '../duplicates/cleanup-job.ts'
import type { EmptyFolder } from '../logic/cleanup-runs.ts'

import { computed, shallowRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import RunProgress from './RunProgress.vue'
import { folderRemovalText, removeFolderLabel, removeFolderTitle, restoreResultText } from '../duplicates/cleanup-run-text.ts'
import { movedText, outcomeText, problemText, progressText, reportText } from '../duplicates/cleanup-text.ts'
import { CLEANUP_RESTORED } from '../logic/duplicates-cleanup.ts'
import { keeperName } from '../logic/duplicates.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { failureReason } from '../trash/trash-text.ts'

const props = defineProps<{
	/** The cleanup job of the app shell (DUPLICATES-006). */
	cleanup: DuplicatesCleanup
	/** Where its confirm opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
}>()

const phase = computed(() => props.cleanup.phase.value)
const report = computed(() => props.cleanup.report.value)
const running = computed(() => phase.value === 'running' || phase.value === 'stopping')
const ended = computed(() => phase.value === 'done' || phase.value === 'partial' || phase.value === 'stopped' || phase.value === 'failed')
const emptyFolders = computed(() => props.cleanup.emptyFolders.folders.value)
const folderOutcome = computed(() => props.cleanup.emptyFolders.outcome.value)
/** The empty folder whose removal the confirm asks about; nothing goes without it (DUPLICATES-006.21). */
const removing = shallowRef<EmptyFolder | null>(null)

/** Moves the confirmed folder to the trash bin. */
function confirmFolder(): void {
	const folder = removing.value
	removing.value = null
	if (folder !== null) {
		fireAndLog(props.cleanup.emptyFolders.remove(folder), 'Removing an empty folder after a cleanup failed')
	}
}
const retryable = computed(() => report.value.skipped.some((result) => result.outcome === 'mergeFailed' || result.outcome === 'failed'))
/** The skipped groups by the name of their kept copy, with why. */
const skipped = computed(() => report.value.skipped.map((result) => ({
	id: result.removal.group.id,
	name: keeperName({ ...result.removal.group, keeper: result.removal.keeper }) ?? result.removal.group.id,
	why: outcomeText(result.outcome),
	files: result.failed.map((file) => ({ fileId: file.fileId, text: `${file.name}: ${failureReason(file.result)}` })),
})))
</script>

<template>
	<section class="duplicates-cleanup" data-duplicates-cleanup>
		<RunProgress
			v-if="running"
			:label="t('honeycomb', 'Moving to trash')"
			:state="phase === 'stopping' ? 'stopping' : 'running'"
			:done="props.cleanup.results.value.length"
			:total="props.cleanup.total.value"
			unit="groups"
			:text="progressText(props.cleanup.results.value.length, props.cleanup.total.value)"
			stoppable
			@stop="props.cleanup.stop()" />
		<p v-else-if="phase === 'restoring'" role="status">
			{{ t('honeycomb', 'Restoring from the trash bin…') }}
		</p>
		<template v-else>
			<p role="status" data-cleanup-report>
				<template v-if="phase === CLEANUP_RESTORED && props.cleanup.restored.value !== null">
					{{ restoreResultText(props.cleanup.restored.value) }}
				</template>
				<template v-else>
					{{ movedText(report.copies) }} {{ reportText(report) }}
				</template>
			</p>
			<NcNoteCard v-if="props.cleanup.problem.value !== null" type="error">
				{{ problemText(props.cleanup.problem.value) }}
			</NcNoteCard>
			<ul v-if="phase !== CLEANUP_RESTORED && skipped.length > 0" class="duplicates-cleanup__skipped" data-cleanup-skipped>
				<li v-for="each in skipped" :key="each.id">
					{{ each.name }}: {{ each.why }}
					<ul v-if="each.files.length > 0">
						<li v-for="file in each.files" :key="file.fileId" data-cleanup-file>
							{{ file.text }}
						</li>
					</ul>
				</li>
			</ul>
			<div class="duplicates-cleanup__actions">
				<BusyButton
					v-if="ended && props.cleanup.runKey.value !== null"
					:busyLabel="t('honeycomb', 'Restoring…')"
					:action="props.cleanup.restore"
					v-bind="tip(t('honeycomb', 'Restore all'))">
					{{ t('honeycomb', 'Restore all') }}
				</BusyButton>
				<BusyButton
					v-if="ended && retryable"
					:busyLabel="t('honeycomb', 'Trying again…')"
					:action="props.cleanup.retry"
					v-bind="tip(t('honeycomb', 'Try again'))">
					{{ t('honeycomb', 'Try again') }}
				</BusyButton>
				<NcButton
					v-for="folder in emptyFolders"
					:key="folder.folderId"
					data-cleanup-remove-folder
					v-bind="tip(removeFolderLabel(folder.path))"
					@click="removing = folder">
					{{ removeFolderLabel(folder.path) }}
				</NcButton>
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Close'))" @click="props.cleanup.dismiss()">
					{{ t('honeycomb', 'Close') }}
				</NcButton>
			</div>
			<p v-if="emptyFolders.length > 0" class="duplicates-cleanup__note">
				{{ t('honeycomb', 'Removing an empty folder is never automatic.') }}
			</p>
			<p v-if="folderOutcome !== null" role="status" data-cleanup-folder-outcome>
				{{ folderRemovalText(folderOutcome.folder.path, folderOutcome.result) }}
			</p>
		</template>
		<ConfirmDialog
			v-if="removing !== null"
			:title="removeFolderTitle(removing.path)"
			:confirmLabel="t('honeycomb', 'Move folder to trash')"
			cancel
			danger
			focusCancel
			:container="props.container"
			@cancel="removing = null"
			@confirm="confirmFolder()">
			<p data-cleanup-folder-confirm>
				{{ t('honeycomb', 'It holds no file or folder, hidden ones included. It goes to the Nextcloud trash bin, where you can restore it.') }}
			</p>
		</ConfirmDialog>
	</section>
</template>

<style scoped>
.duplicates-cleanup {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.duplicates-cleanup p {
	margin: 0;
}

.duplicates-cleanup__skipped {
	margin: 0;
	padding-inline-start: calc(4 * var(--default-grid-baseline));
}

.duplicates-cleanup__note {
	color: var(--color-text-maxcontrast);
}

.duplicates-cleanup__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
