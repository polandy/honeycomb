<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { RunState } from '../shared/feedback.ts'
import type { OrphanedSidecarsRun } from '../trash/orphaned-sidecars-run.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import FolderTree from './FolderTree.vue'
import PageTitleRow from './PageTitleRow.vue'
import RunProgress from './RunProgress.vue'
import { outsideRootsNote } from '../folders/folders-text.ts'
import { libraryFolders } from '../logic/library-roots.ts'
import { jobStatusText, noAnswerText } from '../shared/feedback-text.ts'
import { isRunEnd } from '../shared/feedback.ts'
import { formatFileSize, t } from '../shared/l10n.ts'
import { originalsProtectedText } from '../shared/originals-protected.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'
import { folderText, interruptedScanText, moveEndText, moveProgressText, moveText, scanEndText, scanFactsText, scanProgressText, serverJobText, skipReason, totalText } from '../trash/orphaned-sidecars-text.ts'

const props = withDefaults(defineProps<{
	/** The run, kept by the app shell so it goes on while the view is closed (APP-001.34). */
	run: OrphanedSidecarsRun
	listFolders: (path: string) => Promise<Folder[]>
	/** The library roots; the folders to scan lie inside them while any is set (SETTINGS-001.36). */
	roots?: readonly string[]
	/** The admin protects the originals, so nothing moves (XMP-009.18). */
	protectedOriginals?: boolean
}>(), {
	roots: () => [],
	protectedOriginals: false,
})

const emit = defineEmits<{
	/** Closes the view and goes back to the cull; the run goes on. */
	back: []
}>()

/** The user's folder, which *Whole library* chooses. */
const WHOLE_LIBRARY = '/'
const TRASH_BIN_URL = generateUrl('/apps/files/trashbin')

const run = props.run
/** The one library root is chosen from the start, so the scan can begin at once (SETTINGS-001.37). */
const chosen = ref<string | null>(props.roots.length === 1 ? props.roots[0]! : null)
const offered = async (path: string) => libraryFolders(props.roots, await props.listFolders(path))
const lockedNote = () => t('honeycomb', 'Locked while a job is running')
const disabledNote = (path: string) => (run.locked.value ? lockedNote() : outsideRootsNote(props.roots, path))
const scanning = computed(() => run.phase.value === 'scan' && run.locked.value)
const trashing = computed(() => run.phase.value === 'trash' && run.locked.value)
const runState = computed<RunState | null>(() => {
	const status = run.status.value
	return status === 'idle' ? null : status === 'pausing' || status === 'paused' ? 'running' : status
})
const scanLine = computed(() => (run.status.value === 'pausing' || run.status.value === 'paused' ? jobStatusText(run.status.value) : scanProgressText(run.scanProgress.value.found)))
const scanEnded = computed(() => run.phase.value === 'scan' && runState.value !== null && isRunEnd(runState.value) && runState.value !== 'partial')
const listShown = computed(() => run.phase.value === 'scan' && (run.status.value === 'done' || run.status.value === 'stopped'))
const trashEnded = computed(() => run.phase.value === 'trash' && runState.value !== null && isRunEnd(runState.value))
const interruptedText = computed(() => (run.interrupted.value === null ? '' : interruptedScanText(run.interrupted.value.sidecars.length, run.interrupted.value.path)))
const moveTotal = computed(() => run.trashProgress.value.total)
/** Every sidecar of the move, also after a Retry that sent only part of them. */
const moveAll = computed(() => run.report.value === null ? 0 : run.report.value.trashed + run.report.value.skipped.length + run.report.value.notSent)

/** Chooses a folder, and the list of another folder goes; the chosen one stays chosen when clicked again (XMP-009.10). */
function choose(path: string) {
	if (run.locked.value) {
		return
	}
	if (chosen.value !== path) {
		chosen.value = path
		run.drop()
	}
}
</script>

<template>
	<div>
		<PageTitleRow class="page-title-row--page-width">
			{{ t('honeycomb', 'Orphaned sidecars') }}
			<template #actions>
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Back to the cull'))" @click="emit('back')">
					<template #icon>
						<AppIcon name="back" />
					</template>
					{{ t('honeycomb', 'Back to the cull') }}
				</NcButton>
			</template>
		</PageTitleRow>
		<div class="page-column orphaned-sidecars">
			<p class="orphaned-sidecars__intro">
				{{ props.protectedOriginals
					? t('honeycomb', 'Finds sidecars whose photo or video is no longer in their folder.')
					: t('honeycomb', 'Finds sidecars whose photo or video is no longer in their folder. Nothing moves until you confirm; the trash bin can restore them.') }}
			</p>
			<NcNoteCard v-if="run.interrupted.value !== null && run.status.value === 'idle'" type="info" data-interrupted-scan>
				<p>{{ interruptedText }}</p>
				<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Resume scan'))" @click="run.resumeInterrupted()">
					{{ t('honeycomb', 'Resume scan') }}
				</NcButton>
			</NcNoteCard>
			<p v-if="chosen !== null">
				{{ t('honeycomb', 'Folder: {path}', { path: chosen }) }}
			</p>
			<NcNoteCard v-if="run.locked.value" type="info">
				{{ lockedNote() }}
			</NcNoteCard>
			<FolderTree
				:ticked="chosen === null ? [] : [chosen]"
				:listFolders="offered"
				:roots="props.roots"
				:disabledNote="disabledNote"
				single
				@toggle="choose" />
			<div v-if="!run.locked.value" class="orphaned-sidecars__actions">
				<NcButton :pressed="chosen === WHOLE_LIBRARY" v-bind="blockedTip(t('honeycomb', 'Whole library'), outsideRootsNote(props.roots, WHOLE_LIBRARY))" @click="choose(WHOLE_LIBRARY)">
					{{ t('honeycomb', 'Whole library') }}
				</NcButton>
				<NcButton variant="primary" v-bind="blockedTip(t('honeycomb', 'Find orphaned sidecars'), chosen === null ? t('honeycomb', 'Choose a folder first.') : null)" @click="run.scan(chosen!)">
					{{ t('honeycomb', 'Find orphaned sidecars') }}
				</NcButton>
			</div>
			<template v-if="scanning && runState !== null">
				<RunProgress
					:label="t('honeycomb', 'Sidecar scan')"
					:state="runState"
					:done="run.scanProgress.value.found"
					:total="null"
					unit="sidecars"
					:text="scanLine"
					stoppable
					@stop="run.stop()" />
				<p class="orphaned-sidecars__facts">
					{{ scanFactsText(run.scanProgress.value.size, run.scanProgress.value.folders, run.scanProgress.value.current) }}
				</p>
				<div class="orphaned-sidecars__actions">
					<NcButton v-if="run.status.value === 'running'" v-bind="tip(t('honeycomb', 'Pause'))" @click="run.pause()">
						{{ t('honeycomb', 'Pause') }}
					</NcButton>
					<NcButton v-if="run.status.value === 'pausing'" v-bind="blockedTip(t('honeycomb', 'Pause'), t('honeycomb', 'The running step ends first'))">
						{{ t('honeycomb', 'Pausing…') }}
					</NcButton>
					<NcButton
						v-if="run.status.value === 'paused'"
						variant="primary"
						v-bind="tip(t('honeycomb', 'Resume'))"
						@click="run.resume()">
						{{ t('honeycomb', 'Resume') }}
					</NcButton>
				</div>
			</template>
			<RunProgress
				v-if="scanEnded && runState !== null && run.status.value !== 'done'"
				:label="t('honeycomb', 'Sidecar scan')"
				:state="runState"
				:done="run.scanProgress.value.found"
				:total="null"
				unit="sidecars"
				:text="scanEndText(runState as 'stopped' | 'failed', run.list.value.count, run.list.value.size)" />
			<template v-if="listShown || trashing">
				<NcNoteCard v-if="run.list.value.count === 0" type="success">
					{{ t('honeycomb', 'No orphaned sidecars found.') }}
				</NcNoteCard>
				<template v-else>
					<p v-if="run.status.value === 'done'" class="orphaned-sidecars__total">
						{{ totalText(run.list.value.count, run.list.value.size) }}
					</p>
					<details v-for="folder in run.list.value.folders" :key="folder.path" class="orphaned-sidecars__folder">
						<summary v-bind="tip(folderText(folder.path, folder.count, folder.size))">
							{{ folderText(folder.path, folder.count, folder.size) }}
						</summary>
						<ul>
							<li v-for="sidecar in folder.sidecars" :key="sidecar.fileId">
								{{ sidecar.name }} – {{ formatFileSize(sidecar.size) }}
							</li>
						</ul>
					</details>
					<NcNoteCard v-if="props.protectedOriginals" type="info">
						{{ originalsProtectedText() }}
					</NcNoteCard>
					<div v-else class="orphaned-sidecars__actions">
						<BusyButton
							variant="error"
							:busyLabel="t('honeycomb', 'Moving to trash…')"
							:busy="trashing"
							v-bind="tip(moveText(run.list.value.count))"
							@click="run.move()">
							{{ moveText(run.list.value.count) }}
						</BusyButton>
					</div>
				</template>
			</template>
			<RunProgress
				v-if="trashing && runState !== null"
				:label="t('honeycomb', 'Moving to trash')"
				:state="runState"
				:done="run.trashProgress.value.answered"
				:total="moveTotal"
				unit="sidecars"
				:text="moveProgressText(run.trashProgress.value.answered, moveTotal)"
				stoppable
				@stop="run.stop()" />
			<p v-if="trashing" class="orphaned-sidecars__server-job">
				{{ serverJobText() }}
			</p>
			<template v-if="trashEnded && runState !== null && run.report.value !== null">
				<RunProgress
					:label="t('honeycomb', 'Moving to trash')"
					:state="runState"
					:done="run.trashProgress.value.answered"
					:total="moveTotal"
					unit="sidecars"
					:text="moveEndText(runState as 'done' | 'partial' | 'stopped' | 'failed', run.report.value, run.freed.value, moveAll)">
					<template #actions>
						<NcButton
							v-if="run.canRetry.value"
							variant="primary"
							v-bind="tip(t('honeycomb', 'Retry'))"
							@click="run.retry()">
							{{ t('honeycomb', 'Retry') }}
						</NcButton>
						<NcButton :href="TRASH_BIN_URL" v-bind="tip(t('honeycomb', 'Open trash bin'), undefined, true)">
							{{ t('honeycomb', 'Open trash bin') }}
						</NcButton>
					</template>
				</RunProgress>
				<p v-if="run.noAnswer.value">
					{{ noAnswerText() }}
				</p>
				<details v-if="run.report.value.skipped.length > 0" class="orphaned-sidecars__skipped" open>
					<summary v-bind="tip(t('honeycomb', 'Sidecars that stayed'))">
						{{ t('honeycomb', 'Sidecars that stayed') }}
					</summary>
					<ul>
						<li v-for="skip in run.report.value.skipped" :key="skip.path">
							{{ skip.path }} – {{ skipReason(skip.reason) }}
						</li>
					</ul>
				</details>
			</template>
		</div>
	</div>
</template>

<style scoped>
.orphaned-sidecars {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.orphaned-sidecars__actions {
	display: flex;
	flex-wrap: wrap;
	gap: calc(2 * var(--default-grid-baseline));
}

.orphaned-sidecars__total {
	font-weight: bold;
}

.orphaned-sidecars__facts {
	color: var(--color-text-maxcontrast);
}

.orphaned-sidecars__folder ul,
.orphaned-sidecars__skipped ul {
	max-height: 240px;
	overflow-y: auto;
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}
</style>
