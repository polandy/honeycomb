<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../../api/index.ts'
import type { RunState } from '../../shared/feedback.ts'
import type { SelectionFolders } from '../register.ts'
import type { FolderChanges } from '../selection-folders-api.ts'

import { computed, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from '../../components/AppIcon.vue'
import PageTitleRow from '../../components/PageTitleRow.vue'
import RunProgress from '../../components/RunProgress.vue'
import EmptyFolderConfirm from './EmptyFolderConfirm.vue'
import FolderDetail from './FolderDetail.vue'
import FolderList from './FolderList.vue'
import MoveRunPanel from './MoveRunPanel.vue'
import ResultCard from './ResultCard.vue'
import ScopeScreen from './ScopeScreen.vue'
import StepFooter from './StepFooter.vue'
import TagConfirm from './TagConfirm.vue'
import TagRunPanel from './TagRunPanel.vue'
import TrashConfirm from './TrashConfirm.vue'
import TrashRunPanel from './TrashRunPanel.vue'
import TripMoveConfirm from './TripMoveConfirm.vue'
import { jobStatusText } from '../../shared/feedback-text.ts'
import { t } from '../../shared/l10n.ts'
import { logger } from '../../shared/logger.ts'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { folderState, resolvedIds, resultCard } from '../folder-state.ts'
import { previewOf, withFolder, withPairFlags } from '../preview-model.ts'
import { backText, chooseFoldersText, interruptedText, introText, keepCullingText, latestFailedText, notSavedText, pageTitle, pauseText, pausingText, progressText, resumeText, ruleCountsText, scanAgainText, scanJobTitle, scannedText, tryAgainText } from '../selection-folders-text.ts'
import { tagPlan } from '../tag-plan.ts'
import { step2Unlocked, trashPlan } from '../trash-plan.ts'
import { movePlan } from '../trip-move-plan.ts'
import { useTitleFocus } from '../use-title-focus.ts'

const props = defineProps<{
	module: SelectionFolders
	listFolders: (path: string) => Promise<Folder[]>
}>()

const emit = defineEmits<{
	/** Closes the page; a running scan goes on. */
	back: []
}>()

const scan = props.module.scan
const tagging = props.module.tagging
const trashing = props.module.trashing
const moving = props.module.moving
const api = props.module.api
/** The user chose the scope screen over the last scan's preview. */
const choosing = ref(false)
const openFolderId = ref<number | null>(null)
const title = useTemplateRef<{ $el: HTMLElement }>('title')
const titleFocus = useTitleFocus(title, props.module.scopeStart)
watch(() => props.module.focusId.value, (id) => {
	if (id !== null) {
		openFolderId.value = id
		props.module.clearFocus()
		titleFocus.handedOff()
	}
}, { immediate: true })
/** The scope screen has read its candidates and placed the focus of a start. */
const scopeStarted = ref(false)
watch(() => props.module.scopeStart.value, () => (scopeStarted.value = false))
const notSaved = ref(false)
const confirming = ref(false)
const confirmingTrash = ref(false)
const confirmingMove = ref(false)
const stayedOnly = ref(false)
/** The folder the user is asked to move to the trash bin, empty. */
const removing = ref<number | null>(null)
/** The target folders the user chose, by selection folder. */
const targets = ref<ReadonlyMap<number, string>>(new Map())

const active = computed(() => ['running', 'pausing', 'paused', 'stopping'].includes(scan.status.value))
const preview = computed(() => (scan.latest.value === null ? null : previewOf(scan.latest.value)))
const hasScan = computed(() => (scan.latest.value?.scan ?? null) !== null)
const showScope = computed(() => !active.value && (choosing.value || !hasScan.value || props.module.scopeStart.value !== null))
const scopeSettled = computed(() => !showScope.value || props.module.scopeStart.value === null || scopeStarted.value || scan.loadFailed.value)
const plan = computed(() => tagPlan(preview.value?.folders ?? []))
const taggingBusy = computed(() => tagging.status.value === 'running' || tagging.status.value === 'stopping')
const trashBusy = computed(() => trashing.status.value === 'running' || trashing.status.value === 'stopping')
const trashList = computed(() => trashPlan(preview.value?.folders ?? [], tagging.run.value, new Set(tagging.failedIds.value)))
const unlocked = computed(() => step2Unlocked(preview.value?.folders ?? [], tagging.run.value, active.value || taggingBusy.value))
const writtenPhotos = computed(() => new Set(tagging.run.value?.entries.filter((entry) => entry.action === 'tagged' && entry.removedAt === null).map((entry) => entry.fileId)).size)
const resolved = computed(() => resolvedIds(preview.value?.folders ?? [], tagging.run.value))
const card = computed(() => resultCard(preview.value?.folders ?? [], tagging.run.value))
const moveList = computed(() => movePlan(preview.value?.folders ?? [], tagging.run.value, resolved.value, targets.value))
const moveBusy = computed(() => moving.status.value === 'running' || moving.status.value === 'stopping')
const states = computed(() => new Map((preview.value?.folders ?? []).map((one) => [one.folder.folderId, folderState(one, tagging.run.value, props.module.emptyIds.value)])))
const stayed = computed(() => (stayedOnly.value ? new Set((preview.value?.folders ?? []).filter((one) => resolved.value.has(one.folder.folderId) && one.verdicts.length > 0).map((one) => one.folder.folderId)) : null))
const removingFolder = computed(() => preview.value?.folders.find((one) => one.folder.folderId === removing.value) ?? null)
const openFolder = computed(() => preview.value?.folders.find((folder) => folder.folder.folderId === openFolderId.value) ?? null)
const runState = computed<RunState>(() => (scan.status.value === 'pausing' || scan.status.value === 'paused' ? 'running' : scan.status.value === 'idle' ? 'done' : scan.status.value))
const progressLine = computed(() => {
	const at = scan.place.value
	if (scan.status.value === 'pausing' || scan.status.value === 'paused') {
		return jobStatusText(scan.status.value)
	}
	return at === null ? '' : progressText(at.pass, at.done, at.total, at.level)
})
const scannedLine = computed(() => {
	const latest = scan.latest.value
	const at = latest?.scan?.scannedAt ?? null
	return latest === null || at === null ? null : scannedText(at, latest.folders.length)
})

/**
 *
 */
function confirmTag() {
	confirming.value = false
	const folderIds = [...new Set(plan.value.targets.map((target) => target.folderId))]
	props.module.tag(plan.value.targets, folderIds).catch((error: unknown) => logger.error('The selection-folder tag run failed.', { error }))
}

/** Step 2 after its confirm (SELFOLDERS-005). */
function confirmTrash() {
	confirmingTrash.value = false
	props.module.trash(trashList.value.pairs).catch((error: unknown) => logger.error('The selection-folder trash step failed.', { error }))
}

/** Step 3 after its confirm (SELFOLDERS-006). */
function confirmMove() {
	confirmingMove.value = false
	props.module.move(moveList.value.photos).catch((error: unknown) => logger.error('The selection-folder move step failed.', { error }))
}

/** *Remove empty folder…* after its confirm (SELFOLDERS-006.8). */
function confirmRemove() {
	const folderId = removing.value
	removing.value = null
	if (folderId !== null) {
		props.module.removeFolder(folderId).catch((error: unknown) => logger.error('The selection folder could not be removed.', { error }))
	}
}

/** Takes the folder the user chose for a selection folder's photos. */
function chooseTarget(folderId: number, path: string) {
	targets.value = new Map([...targets.value, [folderId, path]])
}

/**
 *
 */
function start(folderIds: readonly number[]) {
	choosing.value = false
	props.module.clearStart()
	openFolderId.value = null
	scan.start(folderIds).catch((error: unknown) => logger.error('The selection-folder scan failed.', { error }))
}

/** *Scan again*: the folders of the last scan (SELFOLDERS-002.17). */
function scanAgain() {
	start(scan.latest.value?.folders.map((folder) => folder.folderId) ?? [])
}

/**
 *
 */
function resume() {
	scan.resume().catch((error: unknown) => logger.error('The selection-folder scan failed.', { error }))
}

const logSaveError = (error: unknown) => logger.error('Could not save the selection-folder choice.', { error })

/** Shows a change at once and keeps it on the server; a failed save takes it back (F0). */
async function saved(apply: () => void, undo: () => void, save: () => Promise<void>) {
	notSaved.value = false
	apply()
	try {
		await save()
	} catch (error) {
		logSaveError(error)
		undo()
		notSaved.value = true
	}
}

/**
 *
 */
function pairFlags(copyId: number, flags: { excluded?: boolean, notACopy?: boolean }) {
	const before = scan.latest.value
	if (before !== null) {
		saved(() => (scan.latest.value = withPairFlags(before, copyId, flags)), () => (scan.latest.value = before), () => api.savePair(copyId, flags)).catch(logSaveError)
	}
}

/**
 *
 */
function folderChange(folderId: number, changes: FolderChanges) {
	const before = scan.latest.value
	if (before !== null) {
		saved(() => (scan.latest.value = withFolder(before, folderId, changes)), () => (scan.latest.value = before), () => api.saveFolder(folderId, changes)).catch(logSaveError)
	}
}
</script>

<template>
	<div class="selection-folders-page" :data-settled="(scan.load.value !== 'loading' && !props.module.handingOff.value && !titleFocus.pending.value && scopeSettled) || undefined">
		<PageTitleRow ref="title" class="page-title-row--page-width" focusable>
			{{ pageTitle() }}
			<template #actions>
				<NcButton variant="tertiary" v-bind="tip(active ? keepCullingText() : backText())" @click="emit('back')">
					<template #icon>
						<AppIcon name="back" />
					</template>
					{{ active ? keepCullingText() : backText() }}
				</NcButton>
			</template>
		</PageTitleRow>
		<div class="page-column selection-folders">
			<p class="selection-folders__intro">
				{{ introText() }}
			</p>
			<NcNoteCard v-if="notSaved" type="error">
				{{ notSavedText() }}
			</NcNoteCard>
			<ul
				v-if="scan.load.value === 'loading' && !active"
				class="selection-folders__skeleton"
				aria-busy="true"
				data-skeleton>
				<li v-for="row in 4" :key="row" />
			</ul>
			<NcEmptyContent v-else-if="scan.load.value === 'failed' && !active" :name="latestFailedText()">
				<template #action>
					<NcButton variant="primary" v-bind="tip(tryAgainText())" @click="scan.reload()">
						{{ tryAgainText() }}
					</NcButton>
				</template>
			</NcEmptyContent>
			<ScopeScreen
				v-else-if="showScope"
				:api="api"
				:listFolders="props.listFolders"
				:scanned="scan.latest.value?.folders.map((folder) => folder.folderId) ?? []"
				:start="props.module.scopeStart.value"
				@scan="start"
				@placed="scopeStarted = true" />
			<template v-else>
				<template v-if="active && scan.scan.value !== null">
					<RunProgress
						:label="scanJobTitle()"
						:state="runState"
						:done="scan.place.value?.done ?? 0"
						:total="scan.place.value?.total ?? null"
						unit="photos"
						:text="progressLine"
						stoppable
						@stop="scan.stop()" />
					<p class="selection-folders__facts">
						{{ ruleCountsText(scan.scan.value.counts) }}
					</p>
					<div class="selection-folders__actions">
						<NcButton v-if="scan.status.value === 'running' || scan.status.value === 'pausing'" v-bind="scan.status.value === 'running' ? tip(pauseText()) : blockedTip(pausingText(), t('honeycomb', 'The running step ends first'))" @click="scan.pause()">
							{{ scan.status.value === 'running' ? pauseText() : pausingText() }}
						</NcButton>
						<NcButton
							v-if="scan.status.value === 'paused'"
							variant="primary"
							v-bind="tip(resumeText())"
							@click="resume">
							{{ resumeText() }}
						</NcButton>
					</div>
				</template>
				<NcNoteCard v-else-if="scan.interrupted.value && scan.scan.value !== null" type="info" data-interrupted-scan>
					<p>{{ interruptedText(scan.scan.value.passes.match.done, scan.scan.value.copies) }}</p>
					<NcButton variant="primary" v-bind="tip(resumeText())" @click="resume">
						{{ resumeText() }}
					</NcButton>
				</NcNoteCard>
				<div v-if="!active" class="selection-folders__scanned">
					<span v-if="scannedLine !== null">{{ scannedLine }}</span>
					<NcButton variant="primary" v-bind="tip(scanAgainText())" @click="scanAgain">
						{{ scanAgainText() }}
					</NcButton>
					<NcButton variant="tertiary" v-bind="tip(chooseFoldersText())" @click="choosing = true">
						{{ chooseFoldersText() }}
					</NcButton>
				</div>
				<TagRunPanel
					:mode="tagging.mode.value"
					:state="tagging.status.value"
					:done="tagging.place.value?.done ?? 0"
					:total="tagging.place.value?.total ?? 0"
					:report="tagging.report.value"
					:written="writtenPhotos"
					@stop="tagging.stop()"
					@retry="props.module.retryTags()"
					@remove="props.module.untag()" />
				<TrashRunPanel
					:state="trashing.status.value"
					:done="trashing.place.value?.done ?? 0"
					:total="trashing.place.value?.total ?? 0"
					:report="trashing.report.value"
					:unanswered="trashing.unanswered.value"
					@stop="trashing.stop()"
					@scanAgain="scanAgain"
					@reload="props.module.reload()" />
				<MoveRunPanel
					:state="moving.status.value"
					:done="moving.place.value?.done ?? 0"
					:total="moving.place.value?.total ?? 0"
					:report="moving.report.value"
					:unanswered="moving.unanswered.value"
					@stop="moving.stop()" />
				<ResultCard
					v-if="card !== null && !active"
					:card="card"
					:originalsProtected="props.module.originalsProtected()"
					:busy="taggingBusy || trashBusy || moveBusy"
					:stayedOnly="stayedOnly"
					@move="confirmingMove = true"
					@untag="props.module.untag()"
					@showStayed="stayedOnly = !stayedOnly"
					@scanAgain="scanAgain" />
				<div v-if="preview !== null" class="selection-folders__split" :class="{ 'selection-folders__split--open': openFolder !== null }">
					<FolderList
						class="selection-folders__list"
						:preview="preview"
						:openFolderId="openFolderId"
						:running="active"
						:states="states"
						:only="stayed"
						:canRemove="!props.module.originalsProtected() && !moveBusy"
						@removeEmpty="(folderId) => (removing = folderId)"
						@open="(folderId) => (openFolderId = folderId)"
						@included="(folderId, included) => folderChange(folderId, { included })" />
					<FolderDetail
						v-if="openFolder !== null"
						class="selection-folders__detail"
						:preview="openFolder"
						:tagFixed="tagging.written(openFolder.folder.folderId)"
						:moving="trashing.inFlight.value"
						@back="openFolderId = null"
						@pairFlags="pairFlags"
						@trip="(trip) => folderChange(openFolder!.folder.folderId, { trip })"
						@kind="(kind) => folderChange(openFolder!.folder.folderId, { kind })" />
				</div>
				<StepFooter
					v-if="preview !== null && hasScan"
					:tagCount="plan.targets.length"
					:trashCount="unlocked ? trashList.pairs.length : preview.steps.trash"
					:tagDisabled="active || taggingBusy || trashBusy"
					:trashLocked="!unlocked"
					:trashDisabled="trashBusy"
					:originalsProtected="props.module.originalsProtected()"
					:step="writtenPhotos > 0 ? 2 : 1"
					@tag="confirming = true"
					@trash="confirmingTrash = true" />
			</template>
		</div>
		<TagConfirm
			v-if="confirming"
			:plan="plan"
			@cancel="confirming = false"
			@confirm="confirmTag" />
		<TripMoveConfirm
			v-if="confirmingMove"
			:plan="moveList"
			:listFolders="props.listFolders"
			@cancel="confirmingMove = false"
			@confirm="confirmMove"
			@target="chooseTarget" />
		<EmptyFolderConfirm
			v-if="removingFolder !== null"
			:path="removingFolder.folder.path"
			@cancel="removing = null"
			@confirm="confirmRemove" />
		<TrashConfirm
			v-if="confirmingTrash"
			:plan="trashList"
			@cancel="confirmingTrash = false"
			@confirm="confirmTrash" />
	</div>
</template>

<style scoped>
.selection-folders {
	display: grid;
	gap: 12px;
	min-width: 0;
}

.selection-folders__intro,
.selection-folders__facts {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.selection-folders__actions,
.selection-folders__scanned {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.selection-folders__skeleton {
	list-style: none;
	margin: 0;
	padding: 0;
}

.selection-folders__skeleton li {
	height: var(--default-clickable-area);
	margin-bottom: 4px;
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-background-dark);
}

.selection-folders__split--open .selection-folders__list {
	display: none;
}

/* A finger needs 44 px; the token sizes the rows, the skeleton and the buttons alike. */
@media (pointer: coarse) {
	.selection-folders {
		--default-clickable-area: 44px;
	}

	.selection-folders :deep(.button-vue) {
		min-height: var(--default-clickable-area);
	}
}

@media (min-width: 900px) {
	.selection-folders__split {
		display: grid;
		grid-template-columns: 38% minmax(0, 1fr);
		gap: 16px;
		align-items: start;
	}

	.selection-folders__split--open .selection-folders__list {
		display: grid;
	}
}
</style>
