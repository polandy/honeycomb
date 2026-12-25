<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Decision } from '../logic/decision.ts'
import type { GroupId } from '../logic/edit/schema.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Series } from '../logic/series.ts'
import type { EditStep } from '../logic/undo.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { EditContext } from './edit-context.ts'
import type { PanelTab } from './edit-rows.ts'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import LoupeFilmstrip from '../components/LoupeFilmstrip.vue'
import ProgressBar from '../components/ProgressBar.vue'
import CompareButtons from './CompareButtons.vue'
import CopySettingsDialog from './CopySettingsDialog.vue'
import CropTools from './CropTools.vue'
import EditPanel from './EditPanel.vue'
import EditPreview from './EditPreview.vue'
import EditRail from './EditRail.vue'
import EditStage from './EditStage.vue'
import EditTitleRow from './EditTitleRow.vue'
import SavedLines from './SavedLines.vue'
import { orientedSize } from '../logic/edit/geometry.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { infoLines } from '../logic/info-overlay/lines.ts'
import { fileKind } from '../logic/pair-badge.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { INSTANT_LIMIT_MS } from '../shared/feedback.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { useLeaveGuard } from '../shared/leave-guard.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { copyEntries } from './copy-entries.ts'
import { useCropTool } from './crop-tool.ts'
import { EDIT_SCREEN } from './edit-context.ts'
import { useEditKeys } from './edit-keys-flow.ts'
import { CROP_TAB, GROUPS } from './edit-rows.ts'
import { loadingText, savingText } from './edit-text.ts'
import { useCompare } from './use-compare.ts'
import { useEditCopy } from './use-edit-copy.ts'
import { EDIT_PHASE, useEditSession } from './use-edit-session.ts'

const props = withDefaults(defineProps<{
	context: EditContext
	/** The loupe's pictures and the index of the one to edit. */
	pictures: readonly Picture<ListingEntry>[]
	index: number
	/** Whether Edit is offered on the picture (EDIT-004.2). */
	mayEdit?: (picture: Picture<ListingEntry>) => boolean
	decisionOf: (picture: Picture<SourceEntry>) => Decision
	seriesOf: ReadonlyMap<Picture<SourceEntry>, Series<Picture<SourceEntry>>>
	imageUrl: ImageUrlFor
	/** Shows a toast, or an error toast, and returns what closes it. */
	say: (text: string, action?: ToastAction | null) => () => void
	sayError: (text: string) => () => void
	schedule?: Schedule
	observeSize?: ObserveSize
}>(), { mayEdit: () => true, schedule: browserSchedule, observeSize: observeElementSize })

const emit = defineEmits<{
	/** The user goes to the photo at the index. */
	goTo: [index: number]
	/** A save was answered; `stepped` when the user goes on to another photo or stays in Edit, where *Undo* belongs to the edit. */
	savedEdit: [step: EditStep, stepped: boolean]
	/** *Copy to next* wrote the step on the next photo. */
	carried: [step: EditStep]
	/** Takes the latest saved step back. */
	undoSaved: []
	/** The edit is saved and its copy can be made. */
	exportCopy: []
	/** Edit is done or cancelled. */
	leave: []
}>()

/** From this width on the settings stand beside the photo (EDIT-004.3). */
const WIDE = '(min-width: 900px)'
const FIRST_CONTROL = '.edit-panel [role="tab"][aria-selected="true"], .edit-panel button[aria-expanded]'

const root = useTemplateRef<HTMLElement>('editScreen')
const stage = useTemplateRef<InstanceType<typeof EditStage>>('photoStage')
const wide = useMediaQuery(WIDE)
const group = ref<PanelTab>(GROUPS[0]!)
/** The group *Adjust* goes back to from the crop tools. */
let lastGroup: GroupId = GROUPS[0]!
const isCropping = computed(() => group.value === CROP_TAB)
const savedOpen = ref(false)
/** Whether the photo loads longer than an instant (APP-005). */
const isSlow = ref(false)
const picture = computed(() => props.pictures[props.index]!)

const edit = useEditSession({
	context: props.context,
	picture: () => picture.value,
	next: (offset) => {
		const index = props.index + offset
		return props.pictures[index] === undefined ? null : () => emit('goTo', index)
	},
	saved: (step, stepped) => emit('savedEdit', step, stepped),
	say: (text, undo) => props.say(text, undo === undefined ? null : { label: t('honeycomb', 'Undo'), run: undo }),
	sayError: (text) => props.sayError(text),
})
const { session, state } = edit
const isBlocked = computed(() => state.value === EDIT_PHASE.FAILED || state.value === EDIT_PHASE.UNAVAILABLE)
/** Why no control changes the edit now, null while they do. */
const waitText = computed(() => (state.value === EDIT_PHASE.READY ? null : state.value === EDIT_PHASE.SAVING ? savingText() : loadingText()))
/** Whether there is a photo to compare: saving changes nothing about that. */
const isShown = () => state.value === EDIT_PHASE.READY || state.value === EDIT_PHASE.SAVING
/** The crop tool offers neither *Before* nor the split view. */
const compare = useCompare(() => isShown() && !isCropping.value)
/** Why *Before* and the split view cannot run, null while they can. */
const compareText = computed(() => (isShown() ? null : loadingText()))
/** Whether the photo has an edit as it shows now: the open one, else the saved one. */
const isEdited = computed(() => (edit.facts.value === null ? props.context.edits.isEdited(picture.value) : !isNeutral(session.settings.value, edit.facts.value)))
const settled = computed(() => edit.settled.value && stage.value?.settled !== false)

const cropTool = useCropTool({
	crop: () => session.settings.value.crop,
	size: () => (edit.edit.value === null ? null : orientedSize(edit.edit.value.size, edit.edit.value.orientation)),
	change: session.changeCrop,
	turn: session.turn,
	flip: session.flip,
	reset: session.resetCrop,
})

const copying = useEditCopy({
	context: props.context,
	edit,
	pictures: () => props.pictures,
	index: () => props.index,
	mayEdit: (each) => props.mayEdit(each),
	waitText: () => waitText.value,
	screen: () => root.value,
	say: props.say,
	sayError: props.sayError,
	note: (step) => emit('carried', step),
	undo: () => emit('undoSaved'),
})
const entries = computed(() => copyEntries(copying.actions, waitText.value))

const { infoOverlay } = props.context
const info = computed(() => ({
	state: infoOverlay.state.value,
	lines: infoLines({
		index: props.index + 1,
		total: props.pictures.length,
		edited: isEdited.value,
		name: picture.value.baseName,
		captureTime: imageMember(picture.value).captureTime,
		flag: props.decisionOf(picture.value).flag,
		rating: props.decisionOf(picture.value).rating,
	}),
}))

/** Saves and closes; false when the save failed and the edit stays open. */
async function finish(): Promise<boolean> {
	const isSaved = await edit.save()
	if (isSaved) {
		emit('leave')
	}
	return isSaved
}
const done = () => fireAndLog(finish(), 'save the edit')
/** Saves, then asks for the export of the photo; a failed save says so itself (EDIT-008.2). */
async function exportCopy() {
	const shown = picture.value
	if (waitText.value === null && await edit.save(true) && picture.value === shown) {
		emit('exportCopy')
	}
}
const startExport = () => fireAndLog(exportCopy(), 'save the edit to export')
const step = (offset: number) => fireAndLog(edit.step(offset), 'go to another photo in Edit')

/** Drops the changes and closes. */
function cancel() {
	edit.cancel()
	emit('leave')
}

/** Goes to the first group of the panel, or the shown tab of the sheet. */
const focusPanel = () => (root.value?.querySelector<HTMLElement>(FIRST_CONTROL) ?? root.value)?.focus()

/** Leaves the crop tools for the sliders. */
async function adjust() {
	group.value = isCropping.value ? lastGroup : group.value
	await nextTick()
	focusPanel()
}

watch(group, (now) => {
	lastGroup = now === CROP_TAB ? lastGroup : now
})
watch(() => imageMember(picture.value).fileId, cropTool.start)
useLeaveGuard(() => session.dirty.value)
useEditKeys(() => root.value, {
	'edit-auto': session.auto,
	undo: session.undo,
	redo: session.redo,
	zoom: () => stage.value?.toggleZoom(),
	done,
	previous: () => step(-1),
	next: () => step(1),
	before: () => compare.hold('keyboard', true),
	'copy-settings': copying.actions.copy,
	'paste-settings': copying.actions.paste,
	export: startExport,
	'info-overlay': infoOverlay.step,
}, { before: () => compare.hold('keyboard', false) })

let stopWaiting = () => {}
watch(state, (now) => {
	stopWaiting()
	isSlow.value = false
	if (now === EDIT_PHASE.LOADING) {
		stopWaiting = props.schedule(() => (isSlow.value = true), INSTANT_LIMIT_MS)
	}
}, { immediate: true })

const { open } = props.context
const opened = { finish }
onMounted(async () => {
	open.value = opened
	await nextTick()
	focusPanel()
})
onBeforeUnmount(() => {
	stopWaiting()
	if (open.value === opened) {
		open.value = null
	}
})
</script>

<template>
	<div
		ref="editScreen"
		class="edit-screen"
		:class="{ 'edit-screen--wide': wide }"
		role="dialog"
		aria-modal="true"
		:aria-label="t('honeycomb', 'Edit {name}', { name: picture.baseName })"
		tabindex="-1"
		:data-settled="settled">
		<EditTitleRow
			:picture="picture"
			:name="picture.baseName"
			:kind="fileKind(picture, props.decisionOf(picture).keepRaw)"
			:wide="wide"
			:canUndo="session.canUndo.value"
			:canRedo="session.canRedo.value"
			:saving="state === EDIT_PHASE.SAVING"
			:waitText="waitText"
			:cancelOnly="isBlocked"
			:copying="entries"
			@cancel="cancel"
			@undo="session.undo"
			@redo="session.redo"
			@reset="session.reset"
			@export="startExport"
			@saved="savedOpen = true"
			@done="done" />
		<div class="edit-screen__main">
			<div class="edit-screen__photo">
				<EditStage
					ref="photoStage"
					class="edit-screen__stage"
					:class="{ 'edit-screen__stage--hidden': isBlocked }"
					:name="picture.baseName"
					:source="edit.source.value"
					:settings="session.settings.value"
					:orientation="session.orientation.value"
					:loadedOrientation="edit.loadedOrientation.value"
					:dragging="session.isDragging.value"
					:before="compare.isHeld.value"
					:split="compare.split.value"
					:schedule="props.schedule"
					:cropping="isCropping"
					:aspect="cropTool.aspect.value"
					:waitText="waitText"
					:info="info"
					:observeSize="props.observeSize"
					@holdPhoto="compare.hold('photo', $event)"
					@split="compare.move"
					@crop="cropTool.drag"
					@stepInfo="infoOverlay.step"
					@gestureStart="session.gestureStart"
					@gestureEnd="session.gestureEnd"
					@available="edit.setAvailable">
					<template #default="{ size }">
						<EditPreview :picture="picture" :size="size" :imageUrl="props.imageUrl" />
					</template>
				</EditStage>
				<CompareButtons
					v-if="!wide && !isBlocked && !isCropping"
					class="edit-screen__compare"
					layout="stage"
					:waitText="compareText"
					:split="compare.split.value !== null"
					@hold="compare.hold('button', $event)"
					@toggle="compare.toggle" />
				<ProgressBar
					v-if="isSlow"
					class="edit-screen__progress"
					size="full"
					indeterminate
					:label="loadingText()" />
				<div v-if="isBlocked" class="edit-screen__problem" role="alert">
					<p>{{ edit.problem.value }}</p>
					<NcButton
						v-if="state === EDIT_PHASE.FAILED"
						variant="primary"
						v-bind="tip(t('honeycomb', 'Try again'))"
						@click="edit.retry">
						{{ t('honeycomb', 'Try again') }}
					</NcButton>
				</div>
			</div>
			<LoupeFilmstrip
				v-if="wide"
				class="edit-screen__filmstrip"
				:pictures="props.pictures"
				:index="props.index"
				:decisionOf="props.decisionOf"
				:seriesOf="props.seriesOf"
				:imageUrl="props.imageUrl"
				:observeSize="props.observeSize"
				:pinned="null"
				@select="step($event - props.index)" />
		</div>
		<template v-if="!isBlocked">
			<EditPanel
				v-model:group="group"
				class="edit-screen__panel"
				:settings="session.settings.value"
				:source="edit.facts.value"
				:layout="wide ? 'panel' : 'sheet'"
				:disabled="waitText !== null"
				:waitText="waitText ?? undefined"
				@change="session.change"
				@gestureStart="session.gestureStart"
				@gestureEnd="session.gestureEnd"
				@auto="session.auto"
				@toggleGrayscale="session.toggleGrayscale">
				<template #crop>
					<CropTools
						:aspect="cropTool.chip.value"
						:angle="cropTool.frame.value?.angle ?? 0"
						:waitText="waitText"
						@pickAspect="cropTool.pick"
						@swap="cropTool.swap"
						@gestureStart="session.gestureStart"
						@straighten="cropTool.straighten"
						@gestureEnd="session.gestureEnd"
						@turn="cropTool.turn"
						@flip="cropTool.flip"
						@reset="cropTool.reset" />
				</template>
			</EditPanel>
			<EditRail
				v-if="wide"
				class="edit-screen__rail"
				:waitText="waitText"
				:compareText="compareText"
				:split="compare.split.value !== null"
				:cropping="isCropping"
				:copying="entries"
				@hold="compare.hold('button', $event)"
				@toggleSplit="compare.toggle"
				@adjust="fireAndLog(adjust(), 'go to the sliders')"
				@crop="group = CROP_TAB"
				@reset="session.reset"
				@export="startExport"
				@saved="savedOpen = true" />
		</template>
		<SavedLines
			v-if="savedOpen"
			:picture="picture"
			:edit="edit.edit.value"
			:orientation="edit.turnedTo.value"
			:container="EDIT_SCREEN"
			@close="savedOpen = false" />
		<CopySettingsDialog
			v-if="copying.photo.value !== null"
			v-bind="copying.photo.value"
			:selection="copying.selection.value"
			:container="EDIT_SCREEN"
			@copy="copying.confirm"
			@close="copying.close" />
	</div>
</template>

<style scoped src="./edit-screen.css" />
