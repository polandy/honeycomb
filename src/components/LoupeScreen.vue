<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ContextTarget } from '../logic/context-line.ts'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Series } from '../logic/series.ts'
import type { EditStep } from '../logic/undo.ts'
import type { Writability } from '../logic/writability.ts'
import type { LoupeEndSummary, LoupeFolderEnd, LoupeMode, LoupeResults } from '../loupe/photo-loupe-props.ts'

import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import CopySettingsDialog from '../edit/CopySettingsDialog.vue'
import EditScreen from '../edit/EditScreen.vue'
import ExportDialog from '../edit/ExportDialog.vue'
import LoupeLookalikeGroup from './LoupeLookalikeGroup.vue'
import PhotoLoupe from './PhotoLoupe.vue'
import SaveState from './SaveState.vue'
import { listHashRuns, queueHashRuns } from '../api/hash-runs.ts'
import { useCullContext } from '../cull/cull-context.ts'
import { useLoupeCopy } from '../edit/use-loupe-copy.ts'
import { useLoupeEdit } from '../edit/use-loupe-edit.ts'
import { useLoupeExport } from '../edit/use-loupe-export.ts'
import { useGridSubtree } from '../grid/grid-subtree.ts'
import { BROWSE_VIEW } from '../logic/browse-preset.ts'
import { cullFilterName } from '../logic/context-line.ts'
import { COUNT_STATE, isRejected } from '../logic/decision.ts'
import { etagVersion } from '../logic/duplicates.ts'
import { attentionOf, endFacts, unshownIndexes } from '../logic/end-summary.ts'
import { GRID_TIERS, imageMember } from '../logic/image-tiers.ts'
import { assertListedSeries, listedPicture } from '../logic/listing.ts'
import { readLookalikeGroup } from '../logic/lookalike-group.ts'
import { DECISIONS_ONLY, EVERYTHING, PROTECTED_ORIGINALS } from '../logic/opened-source.ts'
import { flagCounts as flagTally } from '../logic/picture-filter.ts'
import { stepFileId } from '../logic/undo.ts'
import { isVideoEntry } from '../logic/video.ts'
import { cullContext } from '../loupe/context-line-flow.ts'
import { cullGroupFlags } from '../loupe/cull-group-flags.ts'
import { LOOKALIKE_PHASE } from '../loupe/loupe-lookalikes.ts'
import { useShownPhotos } from '../loupe/shown-photos.ts'
import { useLookalikeCleanup } from '../loupe/use-lookalike-cleanup.ts'
import { useLookalikeCompare } from '../loupe/use-lookalike-compare.ts'
import { useLookalikeFlags } from '../loupe/use-lookalike-flags.ts'
import { useLookalikeGroup } from '../loupe/use-lookalike-group.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'

const { cull, staleSidecarOf, decide, decideSaying, undoSaying, rotation, deleting, moving, downloading, seriesCompare, unsaved, saves, tagEntry, home, folderTree, loupe, restOffer, toast, toastError, flagApi, settings, updateSettings, viewState, storage, imageUrl, originalsProtected, lookalikeRemoval, sections, modes } = useCullContext()
const { folderSet } = cull
const { shown, overResults, status } = loupe
const search = folderTree?.search
/** The search the loupe pages the results of; null over the cull's own pictures (SEARCH-003.6). */
const results = computed<LoupeResults | null>(() => (overResults.value && search !== undefined ? { query: search.query.value, running: search.status.value.state === 'running' } : null))
const seen = useShownPhotos(() => shown.value?.pictures[shown.value.index], () => (folderSet.value === null ? null : `${folderSet.value.subfolders}:${folderSet.value.paths.join('\n')}`))
/** The RAW that stay, the sizes and the running delete of the open folder set (BROWSE-003.21). */
const facts = computed(() => endFacts(cull.pictures.value, (picture) => isRejected(cull.decisionOf(picture)), deleting.queueFolders()))
/** The end card's summary; its attention line reads the save state and the photos not shown yet (BROWSE-003.22, .23). */
const summary = computed<LoupeEndSummary | null>(() => {
	const unshown = shown.value === null ? [] : unshownIndexes(shown.value.pictures, seen.has)
	const open = cull.seriesSettled.value ? cull.series.value : null
	const series = open === null ? null : { total: cull.everySeries.value.length, done: cull.everySeries.value.length - open.length }
	const attention = attentionOf({ failed: saves.notSaved.value, pending: saves.pending.value, unshown, openSeries: open?.length ?? 0 })
	return { facts: facts.value, attention, retry: cull.retrySave.value, series, openSeries: openFirstSeries }
})
/** The cull's progress and whether its decided count can be shown (DECISIONS-002.26). */
const counted = computed(() => ({ ...cull.progress.value, count: cull.countState.value }))
/** The open folder's end with its decided count and *Mark done* offer, for the end card; in *Cull* the three counts, and a folder set's own end (LOUPE-001.37, BROWSE-003.9, .18, .19). */
const folderEnd = computed<LoupeFolderEnd | null>(() => {
	const end = folderTree?.end.value ?? null
	const culling = cull.preset.value.finishes
	const flags = culling ? flagTally(cull.pictures.value, cull.decisionOf) : null
	if (end !== null) {
		return { ...end, ...counted.value, offer: home.done.endOffer.value, busy: home.done.busy.value, flags, summary: summary.value }
	}
	const folders = folderSet.value?.paths.length ?? 0
	return culling && folders > 1 ? { folder: '', previous: null, next: null, ...counted.value, offer: null, flags, folders, summary: summary.value } : null
})
/** The open folder set's rejected and picked photos, whatever the view hides (LOUPE-001.40). */
const flagCounts = computed(() => {
	const { rejected, picked, unflagged } = flagTally(cull.pictures.value, cull.decisionOf)
	return { rejected, picked, total: rejected + picked + unflagged, allDecided: unflagged === 0 && rejected + picked > 0 }
})
/** Where the shown photo comes from, for the line under the title row (LOUPE-001.41). */
const context = computed(() => {
	const picture = shown.value?.pictures[shown.value.index]
	return cullContext({
		paths: folderSet.value?.paths ?? [],
		roots: settings.value.libraryRoots,
		filter: cullFilterName(cull.filters.value, cull.defaultFilters.value.flags),
		done: home.done.folderState.value,
		results: results.value === null || picture === undefined ? null : { query: results.value.query, folder: picture.folder },
	})
})
const subtree = useGridSubtree({ sections, sectioned: cull.sectioned, filters: cull.filters, listed: () => ({ flags: flagTally(cull.pictures.value, cull.decisionOf), ...cull.progress.value, shown: cull.view.value.length }) })
/** The label of the shown view and whether ⋯ switches it; search results are Browse (BROWSE-002.18). */
const mode = computed<LoupeMode>(() => (results.value !== null
	? { view: BROWSE_VIEW, progress: null, switchable: false }
	: { view: cull.pageView.value, progress: cull.countState.value === COUNT_STATE.FINAL ? subtree.toolbar.value ?? cull.progress.value : null, switchable: true }))
const photoLoupe = useTemplateRef<InstanceType<typeof PhotoLoupe>>('photoLoupe')
/** The group view of the shown photo's copies and similar photos (LOUPE-005.6). */
const lookalikeGroup = useLookalikeGroup<Picture<SourceEntry>>(storage)
const PREVIEW_TIER = GRID_TIERS[1]
/** The shown photo as the group's first card shows it. */
const groupPhoto = computed(() => {
	const picture = lookalikeGroup.photo.value
	if (picture === null) {
		return null
	}
	const member = imageMember(picture)
	const slash = member.path.lastIndexOf('/')
	return { fileId: member.fileId, name: member.path.slice(slash + 1), folder: member.path.slice(0, Math.max(0, slash)).replace(/^\//, ''), preview: imageUrl(member.fileId, PREVIEW_TIER, member.mtime), picture }
})
/** A closed loupe closes its group, so the next loupe opens on the photo. */
watch(photoLoupe, (instance) => instance === null && lookalikeGroup.close())
/** The preview of a file of the look-up's answer, versioned by its etag. */
const previewOf = (fileId: number, etag: string) => imageUrl(fileId, PREVIEW_TIER, etagVersion(etag))
/** The flags of the group's similar photos; the open cull's own state for a photo it holds, and the cull shows and saves what the group sets (LOUPE-005.13–.18). */
const groupFlags = useLookalikeFlags({
	lookup: (fileIds) => flagApi.lookup(fileIds),
	save: cull.saveFlags,
	...cullGroupFlags(cull),
	toast: (message, action) => void toast(message, action),
	toastError: (message, action) => void toastError(message, action),
})
/** The similar photos of the group's answer; the flags are read whenever it shows another answer. */
const groupSimilar = computed(() => {
	const state = lookalikeGroup.photo.value === null ? undefined : photoLoupe.value?.lookalikes.state.value
	return state?.phase === LOOKALIKE_PHASE.READY ? readLookalikeGroup(state.answer)?.similar ?? null : null
})
watch(groupSimilar, (similar) => similar !== null && fireAndLog(groupFlags.read(similar), 'read the flags of the similar photos'))
const groupFlagsView = computed(() => ({ phase: groupFlags.phase.value, flagOf: (fileId: number) => groupFlags.stateOf({ fileId }).flag }))
/** Moving the group's copies to the trash bin; what they leave the cull when the group closes (LOUPE-005.19–.25). */
const groupRemoval = useLookalikeCleanup({
	cleanup: lookalikeRemoval?.cleanup ?? null,
	originalsProtected,
	writeFlagsToXmp: () => settings.value.writeFlagsToXmp,
	handOff: (lookalikeRemoval?.openSelectionFolder ?? null) !== null,
	takeOut: (fileIds) => lookalikeRemoval?.takeOut(fileIds),
	invalidate: (fileIds) => photoLoupe.value?.lookalikes.invalidate(fileIds),
})
/** *Compare them*: the server hash run of the folders, then the group looks its photo up again (LOUPE-005.26). */
const groupCompare = useLookalikeCompare({
	queue: queueHashRuns,
	list: listHashRuns,
	schedule: browserSchedule,
	refresh: () => photoLoupe.value?.lookalikes.refresh(),
})
onBeforeUnmount(groupCompare.stop)
watch(() => lookalikeGroup.photo.value === null, (closed) => closed && groupCompare.stop())
watch(() => lookalikeGroup.photo.value !== null, (open) => (open ? groupRemoval.opened() : groupRemoval.closed()))

/** *Open in Selection folders* on a locked copy: closes the loupe, then opens the page on its folder (LOUPE-005.25). */
async function openSelectionFolder(folder: { folderId: number, path: string }) {
	await loupe.close()
	lookalikeRemoval?.openSelectionFolder?.(folder)
}

/** Reads the shown picture's sidecars first (XMP-003.55). */
watch(() => shown.value?.pictures[shown.value.index], (picture) => {
	if (picture !== undefined) {
		cull.readFirst(listedPicture(picture))
	}
}, { immediate: true })

/** Decides the shown picture, offering *Reject the other N* after a Pick in a folder, not in the results (SEARCH-005.5); a flag under the bar is said in its status line (LOUPE-002.26). */
function decideShown(intent: DecisionIntent, picture: Picture<SourceEntry>) {
	if (overResults.value) {
		decide(intent, [picture])
		return
	}
	if (status.barShown.value && intent.kind === 'flag') {
		decideSaying(intent, [picture], status.say)
		return
	}
	decide(intent, [picture], () => restOffer(intent, listedPicture(picture)))
}

/** Takes back the latest step, says so in the status line, else a toast, and shows its photo again (LOUPE-002.25). */
function undoShown() {
	const step = undoSaying(status.barShown.value ? status.say : (text) => toast(text))
	const fileId = step === null ? null : stepFileId(step)
	const picture = fileId === null ? undefined : cull.pictureOf(fileId)
	if (picture !== undefined) {
		loupe.land({ kind: 'on', picture })
	}
}

const WRITABLE: Writability = 'writable'
/** What the shown pictures allow: the results only decisions. */
const capabilities = computed(() => (results.value !== null ? DECISIONS_ONLY : originalsProtected ? PROTECTED_ORIGINALS : EVERYTHING))
const mayEdit = (picture: Picture<SourceEntry>) => capabilities.value.rotate && cull.writabilityOf(picture) === WRITABLE && !isVideoEntry(imageMember(picture))
const loupeElement = (): HTMLElement | null => photoLoupe.value?.$el ?? null
const copying = useLoupeCopy({ shown: () => shown.value, mayEdit, element: loupeElement, page: loupe.page, say: toast, sayError: toastError, note: cull.note, undo: undoShown })
const exporting = useLoupeExport({ shown: () => shown.value, mayEdit, element: loupeElement, say: toast })
const edit = useLoupeEdit({
	shown: () => shown.value,
	offers: () => capabilities.value.rotate,
	mayEdit,
	inMenu: status.barShown,
	copying: copying.actions,
	exportCopy: exporting.open,
	element: loupeElement,
})

/** Keeps a saved edit for undo and says so, with *Undo* while its photo still shows (EDIT-004.9, .11, .13). */
function editSaved(step: EditStep, stepped: boolean) {
	cull.note(step)
	toast(t('honeycomb', 'Edit saved'), stepped ? null : { label: t('honeycomb', 'Undo'), run: undoShown })
}

/** Opens the compare on the shown series, landing the loupe where it closes. */
function compareSeries(series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>) {
	assertListedSeries(series)
	seriesCompare.startOn(series, listedPicture(picture), loupe.land, 'loupe')
}

/** Opens the compare on the first series not done (BROWSE-003.33). */
function openFirstSeries() {
	const first = cull.series.value[0]
	if (first !== undefined) {
		compareSeries(first, first.members[0]!)
	}
}

/** Opens the two-photo compare on the shown picture and another of its series, landing the loupe on A. */
function compareTwo(members: readonly Picture<SourceEntry>[], picture: Picture<SourceEntry>, other: Picture<SourceEntry>) {
	seriesCompare.pair.openLoupe(listedPicture(picture), listedPicture(other), members.map(listedPicture), (landed) => loupe.land({ kind: 'on', picture: landed }))
}

/** Picks the shown picture and rejects the rest of its series, landing the loupe. */
function pickRest(series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>) {
	assertListedSeries(series)
	seriesCompare.pickRestAndLand(series, listedPicture(picture), loupe.land)
}

/** Rejects the rest of the shown picture's series, those not picked, leaves it unflagged and lands the loupe after the series (LOUPE-002.33). */
function rejectRest(series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>) {
	assertListedSeries(series)
	const rest = series.members.filter((member) => member !== picture && cull.decisionOf(member).flag !== 'picked')
	const intent = { kind: 'flag', flag: 'rejected' } as const
	if (status.barShown.value) {
		decideSaying(intent, rest, status.say)
	} else {
		decide(intent, rest)
	}
	loupe.land({ kind: 'after', series, picked: listedPicture(picture) })
}

/** *Show in folder*: closes the loupe and opens the result's folder with it focused (SEARCH-003.8). */
async function showInFolder(picture: Picture<SourceEntry>) {
	await loupe.close()
	search?.showInFolder(listedPicture(picture))
}

/** A segment of the context line: the grid it opened from, the folder in Browse, or *Folders* for the *Library* (LOUPE-001.41). */
async function openContext(to: ContextTarget) {
	const paths = folderSet.value?.paths ?? []
	await loupe.close()
	if (to.kind === 'library') {
		home.back()
	} else if (to.kind === 'folder' && !(paths.length === 1 && paths[0] === to.path && !overResults.value)) {
		folderTree?.select(to.path)
	}
}

/** The open loupe for the app's keys, with the keys of Edit, copy, paste and export. */
const keyed = computed(() => (photoLoupe.value === null ? null : { hotkeys: { ...photoLoupe.value.hotkeys, edit: edit.open, export: exporting.open, ...copying.keys } }))

defineExpose({ loupe: keyed, groupShown: computed(() => groupPhoto.value !== null) })
</script>

<template>
	<PhotoLoupe
		v-if="shown !== null && folderSet !== null"
		ref="photoLoupe"
		:inert="edit.isOpen.value"
		:class="{ 'loupe-screen__loupe--behind': edit.isOpen.value }"
		:index="shown.index"
		:pictures="shown.pictures"
		:folderSet="folderSet"
		:capabilities="capabilities"
		:decisionOf="cull.decisionOf"
		:decidedOf="cull.decidedOf"
		:seriesOf="cull.seriesOf.value"
		:seriesSettled="cull.seriesSettled.value"
		:qualityOf="cull.qualityOf"
		:tagsOf="cull.tags.tagsOf"
		:writabilityOf="cull.writabilityOf"
		:staleSidecarOf="staleSidecarOf"
		:sidecarsLoadingOf="cull.isUnread"
		:unsaved="unsaved"
		:storage="storage"
		:viewState="viewState"
		:settings="settings"
		:preset="cull.preset.value"
		:mode="mode"
		:imageUrl="imageUrl"
		:downloadBusy="downloading.busy.value"
		:folderEnd="results !== null ? null : folderEnd"
		:results="results"
		:flagCounts="results !== null ? null : flagCounts"
		:undoable="results !== null ? null : cull.undoable.value"
		:status="status.line.value"
		:context="context"
		@switchView="modes?.toggle()"
		@openContext="fireAndLog(openContext($event), 'open the level of the context line')"
		@barShown="status.barShown.value = $event"
		@undo="undoShown"
		@retry="status.tryAgain"
		@update:index="loupe.page"
		@previousFolder="folderTree?.step(-1)"
		@nextFolder="folderTree?.stepOpen()"
		@markDone="home.done.markDone"
		@markDoneNext="home.done.markDoneAndStep"
		@reopen="home.done.reopen"
		@updateSettings="updateSettings"
		@decide="decideShown"
		@toast="toast($event.message, $event.action)"
		@allDecided="deleting.allDecided"
		@move="moving.openShown([], () => 0)"
		@download="downloading.downloadShown([], () => 0)"
		@rotate="(picture, direction) => rotation.rotate(listedPicture(picture), direction)"
		@tag="tagEntry.open([listedPicture($event)])"
		@compareSeries="compareSeries"
		@compareTwo="compareTwo"
		@pickRest="pickRest"
		@openLookalikes="lookalikeGroup.open"
		@rejectRest="rejectRest"
		@showInFolder="fireAndLog(showInFolder(shown.pictures[shown.index]!), 'show the result in its folder')"
		@close="loupe.close">
		<template #saveState="{ word }">
			<SaveState :pending="saves.pending.value" :notSaved="saves.notSaved.value" :word="word" />
		</template>
	</PhotoLoupe>
	<EditScreen
		v-if="edit.isOpen.value && edit.context !== null && shown !== null"
		:context="edit.context"
		:pictures="shown.pictures"
		:index="shown.index"
		:mayEdit="mayEdit"
		:decisionOf="cull.decisionOf"
		:seriesOf="cull.seriesOf.value"
		:imageUrl="imageUrl"
		:say="toast"
		:sayError="toastError"
		@goTo="loupe.page"
		@savedEdit="editSaved"
		@carried="cull.note"
		@undoSaved="undoShown"
		@exportCopy="exporting.open"
		@leave="edit.close" />
	<CopySettingsDialog
		v-if="copying.photo.value !== null && !edit.isOpen.value"
		v-bind="copying.photo.value"
		:selection="copying.selection.value"
		container=".photo-loupe"
		@copy="copying.confirm"
		@close="copying.close" />
	<ExportDialog v-if="exporting.dialog.value !== null" v-bind="exporting.dialog.value" />
	<LoupeLookalikeGroup
		v-if="groupPhoto !== null && photoLoupe !== null"
		:state="photoLoupe.lookalikes.state.value"
		:photo="groupPhoto"
		:scope="lookalikeGroup.scope.value"
		:previewOf="previewOf"
		:flags="groupFlagsView"
		:removal="groupRemoval.view.value"
		:comparing="groupCompare.phase.value"
		@backToPhoto="lookalikeGroup.close"
		@retry="photoLoupe.lookalikes.retry"
		@chooseScope="lookalikeGroup.setScope"
		@setFlag="(photo, flag) => fireAndLog(groupFlags.flag(photo, flag), 'flag a similar photo')"
		@pickThisRejectRest="(focused, others) => fireAndLog(groupFlags.pickRest(focused, others), 'pick a similar photo and reject the rest')"
		@undoFlagStep="fireAndLog(groupFlags.undo(), 'take back the latest flag step of the group')"
		@askRemove="groupRemoval.ask"
		@cancelRemove="groupRemoval.cancel"
		@confirmRemove="fireAndLog(groupRemoval.confirm(), 'move the copies of the group to the trash bin')"
		@compare="fireAndLog(groupCompare.start($event), 'queue the server hash run of the group')"
		@openSelectionFolder="fireAndLog(openSelectionFolder($event), 'hand a locked copy to Selection folders')" />
</template>

<style scoped>
/* Edit covers the loupe, which keeps its place and zoom behind it. */
.loupe-screen__loupe--behind {
	visibility: hidden;
}
</style>
