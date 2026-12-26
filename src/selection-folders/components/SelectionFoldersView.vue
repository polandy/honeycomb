<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../../api/index.ts'
import type { SelectionFolders } from '../register.ts'
import type { FolderChanges } from '../selection-folders-api.ts'

import { computed, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from '../../components/AppIcon.vue'
import PageTitleRow from '../../components/PageTitleRow.vue'
import EmptyFolderConfirm from './EmptyFolderConfirm.vue'
import FolderDetail from './FolderDetail.vue'
import FolderList from './FolderList.vue'
import ResultCard from './ResultCard.vue'
import ScopeScreen from './ScopeScreen.vue'
import StepFooter from './StepFooter.vue'
import TagConfirm from './TagConfirm.vue'
import TrashConfirm from './TrashConfirm.vue'
import TripMoveConfirm from './TripMoveConfirm.vue'
import { t } from '../../shared/l10n.ts'
import { logger } from '../../shared/logger.ts'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { folderState, resolvedIds, resultCard } from '../folder-state.ts'
import { nextStepText, restingText, useFooterRun } from '../footer-status.ts'
import { previewOf, withFolder, withPairFlags } from '../preview-model.ts'
import { noTagsToRemoveText, stillRunningText } from '../selection-folders-step-text.ts'
import { backText, chooseFoldersText, interruptedText, introText, keepCullingText, latestFailedText, notSavedText, pageTitle, pauseText, pausingText, removeTagsText, resumeText, ruleCountsText, scanAgainText, scannedText, tryAgainText } from '../selection-folders-text.ts'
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

const { scan, tagging, trashing, moving, api, facts } = props.module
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
const folders = computed(() => preview.value?.folders ?? [])
const scanPaused = computed(() => scan.status.value === 'paused')
const pauseLabel = computed(() => (scan.status.value === 'pausing' ? pausingText() : pauseText()))
const pauseTip = computed(() => (scan.status.value === 'pausing' ? blockedTip(pausingText(), t('honeycomb', 'The running step ends first')) : tip(pauseText())))
const showSkeleton = computed(() => scan.load.value === 'loading' && scan.latest.value === null && !active.value)
const showLoadFailed = computed(() => scan.load.value === 'failed' && !active.value)
const hasScan = computed(() => (scan.latest.value?.scan ?? null) !== null)
const showScope = computed(() => !active.value && (choosing.value || !hasScan.value || props.module.scopeStart.value !== null))
const scopeSettled = computed(() => !showScope.value || props.module.scopeStart.value === null || scopeStarted.value || scan.loadFailed.value)
const settled = computed(() => scan.load.value !== 'loading' && !props.module.handingOff.value && !titleFocus.pending.value && scopeSettled.value)
const plan = computed(() => tagPlan(folders.value))
const taggingBusy = computed(() => tagging.status.value === 'running' || tagging.status.value === 'stopping')
const trashBusy = computed(() => trashing.status.value === 'running' || trashing.status.value === 'stopping')
const trashList = computed(() => trashPlan(folders.value, tagging.run.value, facts.value))
const unlocked = computed(() => step2Unlocked(folders.value, tagging.run.value, active.value || taggingBusy.value, facts.value))
const written = computed(() => (tagging.run.value?.entries ?? []).filter((entry) => entry.action === 'tagged' && entry.removedAt === null))
const writtenPhotos = computed(() => new Set(written.value.map((entry) => entry.fileId)).size)
const tickedIds = computed(() => new Set(folders.value.filter((one) => one.folder.included).map((one) => one.folder.folderId)))
const removable = computed(() => written.value.some((entry) => tickedIds.value.has(entry.folderId)))
const resolved = computed(() => resolvedIds(folders.value, tagging.run.value, facts.value))
const card = computed(() => resultCard(folders.value, tagging.run.value, facts.value))
const moveList = computed(() => movePlan(folders.value, tagging.run.value, resolved.value, targets.value))
const moveBusy = computed(() => moving.status.value === 'running' || moving.status.value === 'stopping')
const states = computed(() => new Map(folders.value.map((one) => [one.folder.folderId, folderState(one, tagging.run.value, props.module.emptyIds.value, facts.value)])))
const stayed = computed(() => (stayedOnly.value ? new Set(folders.value.filter((one) => resolved.value.has(one.folder.folderId) && one.verdicts.length > 0).map((one) => one.folder.folderId)) : null))
const removingFolder = computed(() => preview.value?.folders.find((one) => one.folder.folderId === removing.value) ?? null)
const openFolder = computed(() => preview.value?.folders.find((folder) => folder.folder.folderId === openFolderId.value) ?? null)
const stepBusy = computed(() => active.value || taggingBusy.value || trashBusy.value || moveBusy.value)
/** Why *Remove these tags* cannot start; null when it can. */
const untagBlocked = computed(() => (stepBusy.value ? stillRunningText() : removable.value ? null : noTagsToRemoveText()))
const footerRun = useFooterRun(props.module)
const nextStep = computed(() => nextStepText({
	locked: !unlocked.value,
	tag: plan.value.targets.length,
	trash: props.module.originalsProtected() ? 0 : trashList.value.pairs.length,
	move: props.module.originalsProtected() ? 0 : card.value?.selectionOnly ?? 0,
	nothingToTrash: card.value?.nothingToTrash ?? 0,
}))
const scannedLine = computed(() => {
	const latest = scan.latest.value
	const at = latest?.scan?.scannedAt ?? null
	return latest === null || at === null ? null : scannedText(at, latest.folders.length)
})

/** Step 1 after its confirm (SELFOLDERS-004). */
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

/** Scans the folders the user chose. */
function start(folderIds: readonly number[]) {
	choosing.value = false
	props.module.clearStart()
	openFolderId.value = null
	props.module.scanFolders(folderIds).catch((error: unknown) => logger.error('The selection-folder scan failed.', { error }))
}

/** Goes on with a paused scan or one a reload left (SELFOLDERS-002.15). */
function resume() {
	props.module.resumeScan().catch((error: unknown) => logger.error('The selection-folder scan failed.', { error }))
}

/** *Scan again*: the folders of the last scan (SELFOLDERS-002.17). */
function scanAgain() {
	start(scan.latest.value?.folders.map((folder) => folder.folderId) ?? [])
}

/** *Remove these tags* (SELFOLDERS-004.7). */
function untag() {
	props.module.untag().catch((error: unknown) => logger.error('The selection-folder tag run failed.', { error }))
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

/** Keeps what the user said about a copy. */
function pairFlags(copyId: number, flags: { excluded?: boolean, notACopy?: boolean }) {
	const before = scan.latest.value
	if (before !== null) {
		saved(() => (scan.latest.value = withPairFlags(before, copyId, flags)), () => (scan.latest.value = before), () => api.savePair(copyId, flags)).catch(logSaveError)
	}
}

/** Keeps a changed trip, kind or tick of a folder. */
function folderChange(folderId: number, changes: FolderChanges) {
	const before = scan.latest.value
	if (before !== null) {
		saved(() => (scan.latest.value = withFolder(before, folderId, changes)), () => (scan.latest.value = before), () => api.saveFolder(folderId, changes)).catch(logSaveError)
	}
}
</script>

<template>
	<div class="selection-folders-page" :data-settled="settled || undefined">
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
				v-if="showSkeleton"
				class="selection-folders__skeleton"
				aria-busy="true"
				data-skeleton>
				<li v-for="row in 4" :key="row" />
			</ul>
			<NcEmptyContent v-else-if="showLoadFailed" :name="latestFailedText()">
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
				<NcNoteCard v-if="!active && scan.interrupted.value && scan.scan.value !== null" type="info" data-interrupted-scan>
					<p>{{ interruptedText(scan.scan.value.passes.match.done, scan.scan.value.copies) }}</p>
					<NcButton variant="primary" v-bind="tip(resumeText())" @click="resume">
						{{ resumeText() }}
					</NcButton>
				</NcNoteCard>
				<div class="selection-folders__head">
					<div class="selection-folders__scanned" :class="{ 'selection-folders__idle': !active }" :inert="!active">
						<span class="selection-folders__facts">{{ scan.scan.value === null ? '' : ruleCountsText(scan.scan.value.counts) }}</span>
						<NcButton
							v-if="scanPaused"
							variant="primary"
							v-bind="tip(resumeText())"
							@click="resume">
							{{ resumeText() }}
						</NcButton>
						<NcButton v-else v-bind="pauseTip" @click="scan.pause()">
							{{ pauseLabel }}
						</NcButton>
					</div>
					<div class="selection-folders__scanned" :class="{ 'selection-folders__idle': active }" :inert="active">
						<span v-if="scannedLine !== null">{{ scannedLine }}</span>
						<NcButton variant="primary" v-bind="tip(scanAgainText())" @click="scanAgain">
							{{ scanAgainText() }}
						</NcButton>
						<NcButton variant="tertiary" v-bind="tip(chooseFoldersText())" @click="choosing = true">
							{{ chooseFoldersText() }}
						</NcButton>
						<NcButton
							variant="tertiary"
							v-bind="blockedTip(removeTagsText(), untagBlocked)"
							data-remove-tags
							@click="untag">
							{{ removeTagsText() }}
						</NcButton>
					</div>
				</div>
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
				<ResultCard
					v-if="card !== null && !active"
					:card="card"
					:originalsProtected="props.module.originalsProtected()"
					:busy="stepBusy"
					:removable="removable"
					:stayedOnly="stayedOnly"
					@move="confirmingMove = true"
					@untag="untag"
					@showStayed="stayedOnly = !stayedOnly"
					@scanAgain="scanAgain" />
				<StepFooter
					:tagCount="plan.targets.length"
					:trashCount="unlocked ? trashList.pairs.length : preview?.steps.trash ?? 0"
					:tagDisabled="stepBusy"
					:trashLocked="!unlocked"
					:trashDisabled="stepBusy"
					:originalsProtected="props.module.originalsProtected()"
					:step="writtenPhotos === 0 ? 1 : 2"
					:run="footerRun"
					:resting="restingText(writtenPhotos)"
					:next="nextStep"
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
/* The page fills the view and the footer ends it, so the footer stays at the bottom edge however long the content is. */
.selection-folders-page {
	display: flex;
	flex-direction: column;
	min-height: 100%;
}

.selection-folders {
	display: flex;
	flex: 1 0 auto;
	flex-direction: column;
	gap: 12px;
	padding-block-end: 0;
}

.selection-folders > * {
	min-width: 0;
}

.selection-folders__intro,
.selection-folders__facts {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.selection-folders__head {
	display: grid;
}

/* The two rows share a cell, so nothing below moves when a scan starts or ends. */
.selection-folders__head > * {
	grid-area: 1 / 1;
}

.selection-folders__idle {
	visibility: hidden;
}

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
