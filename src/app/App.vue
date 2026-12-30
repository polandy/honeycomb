<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { AppSeams } from './app-seams.ts'

import { computed, onScopeDispose, ref, toRaw, useTemplateRef, watch } from 'vue'
import AppLayout from '../components/AppLayout.vue'
import AppTooltip from '../components/AppTooltip.vue'
import BrowsePane from '../components/BrowsePane.vue'
import CopyStrip from '../components/CopyStrip.vue'
import CullDialogs from '../components/CullDialogs.vue'
import CullFinished from '../components/CullFinished.vue'
import DuplicatesView from '../components/DuplicatesView.vue'
import FolderPicker from '../components/FolderPicker.vue'
import FoldersHome from '../components/FoldersHome.vue'
import GridScreen from '../components/GridScreen.vue'
import GridSkeleton from '../components/GridSkeleton.vue'
import ImmichConnectionDialog from '../components/ImmichConnectionDialog.vue'
import ImmichScreen from '../components/ImmichScreen.vue'
import ImmichState from '../components/ImmichState.vue'
import JobStrip from '../components/JobStrip.vue'
import LeaveCullDialog from '../components/LeaveCullDialog.vue'
import ListFailedState from '../components/ListFailedState.vue'
import LoupeScreen from '../components/LoupeScreen.vue'
import MoveInterrupted from '../components/MoveInterrupted.vue'
import NoFolderState from '../components/NoFolderState.vue'
import OrphanedSidecarsView from '../components/OrphanedSidecarsView.vue'
import SeriesCompareScreen from '../components/SeriesCompareScreen.vue'
import SettingsDialog from '../components/SettingsDialog.vue'
import ShortcutSheet from '../components/ShortcutSheet.vue'
import SimilarityView from '../components/SimilarityView.vue'
import TagEntry from '../components/TagEntry.vue'
import ToastDetails from '../components/ToastDetails.vue'
import UndoToast from '../components/UndoToast.vue'
import WhatsNewCard from '../whatsnew/WhatsNewCard.vue'
import { useBrowsePosition } from '../browse/browse-position-flow.ts'
import { FOLDER_TREE_READ, useBrowseTree } from '../browse/browse-tree-flow.ts'
import { useFolderStep } from '../browse/folder-step.ts'
import { useSubtreeSections } from '../browse/subtree-sections-flow.ts'
import { useAppCopy } from '../copy/copy-app.ts'
import { useCullBack } from '../cull/cull-back.ts'
import { provideCullContext } from '../cull/cull-context.ts'
import { useCullFinished } from '../cull/cull-finished.ts'
import { useCull } from '../cull/cull-flow.ts'
import { flagsNotSavedText, flagsTryAgain } from '../cull/decision-text.ts'
import { useFinishedCard } from '../cull/finished-card.ts'
import { folderImageUrl, folderPictureSource } from '../cull/folder-picture-source.ts'
import { imageRequests } from '../cull/image-requests.ts'
import { useLeavePrompt } from '../cull/leave-prompt.ts'
import { useTagEntryTargets } from '../cull/tag-entry-targets.ts'
import { useToastedDecisions } from '../cull/toasted-decisions.ts'
import { useDownloadFlow } from '../download/download-flow.ts'
import { EDIT_SCREEN, provideEditContext, withoutEditKeys } from '../edit/edit-context.ts'
import { useFoldersHome } from '../folders/folders-home.ts'
import { FOLDER_SCAN } from '../folders/folders.ts'
import { useGridDone } from '../folders/grid-done-flow.ts'
import { useRecent } from '../folders/recent-flow.ts'
import { useResume } from '../folders/resume.ts'
import { focusedFileId, gridHotkeys } from '../grid/grid-hotkeys.ts'
import { useSelectionMode } from '../grid/selection-mode.ts'
import { useImmichApp } from '../immich/immich-app.ts'
import { useImmichOnly } from '../immich/immich-only-flow.ts'
import { connectionLines } from '../immich/immich-text.ts'
import { BROWSE_VIEW, CULL_VIEW } from '../logic/browse-preset.ts'
import { filesOf } from '../logic/delete-summary.ts'
import { isInsideRoots } from '../logic/library-roots.ts'
import { isListingPicture } from '../logic/listing.ts'
import { positionFileId } from '../logic/resume-position.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { pairingSettings } from '../logic/settings.ts'
import { immichHiddenKeys, protectedHiddenKeys } from '../logic/source-keys.ts'
import { pictureState } from '../logic/xmp-cache.ts'
import { openFirstUndecided, useLoupeOpening } from '../loupe/loupe-opening.ts'
import { useMoveFlow } from '../move/move-flow.ts'
import { useMoveRecord } from '../move/move-record-flow.ts'
import { searchHotkeys } from '../search/search-keys.ts'
import { SelectionFoldersView, useSelectionFolders } from '../selection-folders/register.ts'
import { useCullCompare } from '../series/cull-compare.ts'
import { notInSeriesHint } from '../series/not-in-series.ts'
import { useRestOffer } from '../series/rest-offer.ts'
import { useSettings } from '../settings/settings-flow.ts'
import { readOnce, useViewState } from '../settings/view-state-flow.ts'
import { freshCheck } from '../shared/fresh-check-run.ts'
import { useHotkeys } from '../shared/hotkeys-flow.ts'
import { useJobs } from '../shared/jobs.ts'
import { useLeaveGuard } from '../shared/leave-guard.ts'
import { loggedStorage } from '../shared/logged-storage.ts'
import { statusRegion } from '../shared/status-region.ts'
import { useToast } from '../shared/toast.ts'
import { useAppRotation } from '../sidecars/rotation-flow.ts'
import { useBundledSidecars } from '../sidecars/sidecar-bundle.ts'
import { useSidecarFlow } from '../sidecars/sidecar-flow.ts'
import { useXmpExport } from '../sidecars/xmp-export-flow.ts'
import { useActiveTime } from '../statistics/active-time-run.ts'
import { useYearReviewHint } from '../statistics/year-review-hint.ts'
import { useDeleteFlow } from '../trash/delete-flow.ts'
import { useAppDeleteJob } from './app-delete-job.ts'
import { useAppDialogs } from './app-dialogs.ts'
import { useAppDuplicates } from './app-duplicates.ts'
import { fileKeys } from './app-file-keys.ts'
import { useLibraryCleanup } from './app-library-cleanup.ts'
import { useAppModes } from './app-modes.ts'
import { useAppOrphanedSidecars } from './app-orphaned-sidecars.ts'
import { IN_APP_PAGES, useAppPages } from './app-pages.ts'
import { APP_SEAMS } from './app-seams.ts'
import { useAppSimilarity } from './app-similarity.ts'
import { useFolderSetOpening } from './app-source.ts'
import { useAppWhatsNew } from './app-whats-new.ts'

const props = withDefaults(defineProps<AppSeams>(), APP_SEAMS)
const toast = useToast(props.schedule)
const isAdmin = props.admin()
const originalsProtected = props.originalsProtected()
const permanentDelete = props.permanentDelete()
const { settings, settled: settingsSettled, update: updateSettings } = useSettings({ loadSettings: props.loadSettings, saveSettings: props.saveSettings, saveSettingsList: props.saveSettingsList }, toast.showError)
const viewStateApi = readOnce(props.viewState)
const viewState = useViewState(viewStateApi, props.storage)
const yearReviewHint = useYearReviewHint(viewStateApi, props.today, props.decidedIn)
const dialogs = useAppDialogs({ clearCache: props.clearCache, cleanUp: props.cleanUp }, toast)
const { settingsOpen, settingsSection, openSettings, openSettingsTarget, shortcutsOpen, connectionOpen, toggleShortcuts } = dialogs
const sidecarFlow = useSidecarFlow(props.sidecars, toast.show, toast.showError)
const jobs = useJobs()
const deleteJob = useAppDeleteJob({ api: props.rejects, now: props.clock, wait: waitSeconds(props.schedule), permanentDelete: () => permanentDelete, announce: statusRegion.announce, schedule: props.schedule }, jobs)
const sidecars = deleteJob.sparing(useBundledSidecars(sidecarFlow.sync, props.schedule, props.onPageHide), sidecarFlow.notWritten)
const folderPictures = folderPictureSource({ listEntries: props.listEntries, imageUrl: props.imageUrl, saveFlags: (items, options) => props.flags.save(items, options) })
const similarity = useAppSimilarity({ hashes: props.similarityHashes, listEntries: props.listEntries, pairing: () => pairingSettings(settings.value), measureImage: props.measureImage, saveQualityValues: props.saveQualityValues, schedule: props.schedule, storage: props.storage, clock: props.clock }, jobs)
const orphaned = useAppOrphanedSidecars(props.orphanedSidecars, props.storage, jobs)
const images = imageRequests({ hashImage: props.hashImage, measureImage: props.measureImage, warmPreviews: props.warmPreviews })
const rotation = useAppRotation(sidecarFlow.sync)
const edit = provideEditContext({ sync: sidecarFlow.sync, toast, imageUrl: props.imageUrl, turnOf: rotation.turnOf, setOrientation: rotation.set, loads: images.loads, flushWrites, viewState: viewStateApi, listFolders: listCountedFolders, listEntries: props.listEntries, reloadFolder, pairing: () => pairingSettings(settings.value), jobs })
const cull = useCull({ hashImage: images.hashImage, saveVisualHashes: props.saveVisualHashes, measureImage: images.measureImage, saveQualityValues: props.saveQualityValues, paused: () => similarity.run.hashing.value, wait: waitSeconds(props.schedule), warmPreviews: images.warmPreviews, flags: { ...props.flags, save: folderPictures.decide }, lookupSeries: props.lookupSeries, saveSeries: props.saveSeries, tags: props.tags, isEdited: edit.edits.isEdited }, props.storage, () => settings.value, sidecars, flagsNotSaved, (step, back, settled) => edit.effect(step, back, settled))
const { folderSet, pictures, folders, view, progress, filtersOpen, pickerOpen, tileSize } = cull
onScopeDispose(props.onPageHide(cull.hideFlags))
const gridScreen = useTemplateRef<InstanceType<typeof GridScreen>>('gridScreen')
const grid = computed(() => gridScreen.value?.grid ?? null)
/** The folders below the path, for the picker and the move dialog, which count pictures with the user's extension lists (LISTING-003.24). */
function listCountedFolders(path: string) {
	return props.listFolders(path, { rawExtensions: cull.pairing.value.rawExtensions, renderedExtensions: cull.pairing.value.renderedExtensions })
}
const selectionFolders = useSelectionFolders(jobs, listCountedFolders, props.selectionFolders, { list: (path, pairing) => props.listEntries(path, false, [], { pairing }), pairing: () => cull.pairing.value, toast })
const duplicates = useAppDuplicates(props.duplicates, props.schedule, jobs, props.imageUrl, { settings: () => settings.value, originalsProtected, openSelectionFolder: selectionFolders.openFolder })
const { openPage, closePages, pageShown } = useAppPages({ similarity, 'orphaned-sidecars': orphaned, duplicates, 'selection-folders': selectionFolders })
const loupeOpening = useLoupeOpening((index) => grid.value?.reveal(index), cull.passes, () => cull.preset.value.autoAdvance)
const { loupe, picture: shownInLoupe, land: landInLoupe } = loupeOpening
watch(shownInLoupe, sidecars.leave)
/** The file the loupe shows, null while it is closed. */
const shownFile = () => (shownInLoupe() === null ? null : positionFileId(shownInLoupe()!))
const loupeScreen = useTemplateRef<InstanceType<typeof LoupeScreen>>('loupeScreen')
const headerShown = ref(true)
/** Opens the loupe on the shown picture at the index. */
const openLoupe = (index: number) => (loupe.value = { pictures: view.value, index })
const selection = useSelectionMode(() => view.value, pictures)
const { selected } = selection
watch(cull.pairing, selection.selectNone)
const cullFinished = useCullFinished({ folderSet: () => folderSet.value, pictures: () => pictures.value, decisionOf: cull.decisionOf, decidedOf: cull.decidedOf, now: props.clock, finishes: () => cull.preset.value.finishes })
sidecarFlow.onSaved((saved) => {
	[cullFinished.saved, cull.sidecarsSaved].forEach((listen) => listen(saved))
	sidecarFlow.noteSaved(saved, { seen: () => viewState.xmpSetupSeen.value, dismiss: viewState.dismissXmpSetup })
})
const { decide, decideSaying, undoSaying, pickRest, clearFlags, reduceSeries, tag, removeFromSeries, dissolveSeries, mergeSeries, markSeries, editSelection, undo, redo } = cullFinished.watching(useToastedDecisions(cull, toast.show, toast.showError, { seen: () => viewState.rejectHintSeen.value, dismiss: viewState.dismissRejectHint }))
const tagEntry = useTagEntryTargets()
const seriesCompare = useCullCompare({ series: () => cull.series.value, decisionOf: cull.decisionOf, decide: decideInCompare, pickRest, removeFromSeries, dissolve: dissolveSeries, everySeries: () => cull.everySeries.value, merge: mergeSeries, markSeries, settings: () => settings.value, updateSettings, toast: (shown) => toast.show(shown.message, shown.action), holdHashes: cull.holdHashes, undo })
const restOffer = useRestOffer({ seriesOf: () => cull.seriesOf.value, decisionOf: cull.decisionOf, compare: seriesCompare, shown: shownInLoupe, land: landInLoupe })
/** Says flags the server did not take: in the loupe's status line while its bar shows, else in an error toast (LOUPE-002.29, XMP-008.17). */
function flagsNotSaved(photos: number, tryAgain: () => void, taken: readonly Picture<ListingEntry>[]) {
	loupeOpening.notSaved(taken, tryAgain, () => toast.showError(flagsNotSavedText(photos), flagsTryAgain(tryAgain)))
}
/** Decides in the series compare, offering *Reject the other N* after a Pick in its viewer. */
function decideInCompare(intent: DecisionIntent, picture: Picture<ListingEntry>, inViewer: boolean) {
	decide(intent, [picture], () => (inViewer ? restOffer(intent, picture) : null))
}
const seriesScreen = useTemplateRef<InstanceType<typeof SeriesCompareScreen>>('seriesScreen')
const immichScreen = useTemplateRef<InstanceType<typeof ImmichScreen>>('immichScreen')
const overlayScreen = computed(() => (edit.open.value !== null ? EDIT_SCREEN : loupe.value !== null || immichScreen.value?.loupe ? '.photo-loupe' : seriesCompare.viewer.open.value ? '.series-viewer' : undefined))
const check = freshCheck(folderPictures, { pairing: () => cull.pairing.value, writable: (picture) => cull.writabilityOf(picture) === 'writable', seedSidecar: sidecarFlow.sync.seed })
/** Decides the steps waiting for their sidecar read, writes the waiting sidecars and waits for the flag saves in flight, before a delete or move reads the folders again (XMP-003.30, DELETE-002.28). */
async function flushWrites() {
	await cull.flushSteps()
	await sidecars.flush()
	await Promise.all([cull.flushFlags(), edit.flush()])
}
const xmpExport = useXmpExport(sidecarFlow, { pictures: () => pictures.value.filter((picture) => cull.writabilityOf(picture) === 'writable'), decisionOf: cull.decisionOf, flush: flushWrites })
const deleting = useDeleteFlow({ pictures: () => pictures.value, view: () => view.value, decisionOf: cull.decisionOf, decide, flush: flushWrites, current: sidecarFlow.sync.current, check, start: deleteJob.startPlanned, pairing: () => cull.pairing.value, folderSet: () => folderSet.value, removeFiles: cull.removeFiles, loupe, toast: toast.show, reload: () => reloadFolder(true), onDeleted: cullFinished.deleted, originalsProtected, queueMarkOf: deleteJob.markOf, queueFolders: () => deleteJob.progress.value.folders })
cullFinished.waitWhile(() => loupe.value !== null || seriesCompare.open.value || seriesCompare.pair.open.value || deleting.dialog.value !== null)
const moveRecord = useMoveRecord({ store: loggedStorage(props.sessionStorage), user: props.user(), now: props.now, listed: () => pictures.value.flatMap(filesOf) })
const moving = useMoveFlow({ view: () => view.value, settings: () => settings.value, updateSettings, probe: props.move.probeTargets, move: props.move.movePictures, flush: flushWrites, current: sidecarFlow.sync.current, check, removeFiles: cull.removeFiles, restoreFiles: cull.restoreFiles, listing: () => folderSet.value, blocked: () => folderSet.value?.paths ?? [], loupe, toast: toast.show, error: toast.showError, reload: reloadFolder, record: moveRecord })
const downloading = useDownloadFlow({ ...props.download, view: () => view.value, loupe, toast: toast.show, error: toast.showError })
const recent = useRecent(props.positions, folderPictures, { folderSet: () => folderSet.value, progress: () => progress.value, count: () => cull.countState.value, pairing: () => cull.pairing.value, settleSteps: cull.flushSteps }, toast.showError)
const activeTime = useActiveTime(props.clock)
const resume = useResume(recent.positions, { folderSet: () => folderSet.value, pictures: () => pictures.value, view: () => view.value, progress: () => progress.value, countState: () => cull.countState.value, decidedOf: cull.decidedOf, shown: shownInLoupe, openLoupe, pageView: () => cull.pageView.value, focused: () => focusedFileId(view.value, grid.value), recorded: () => cull.recorded.value, takeActiveSeconds: activeTime.take, giveBackActiveSeconds: activeTime.giveBack, lookWhile: cullFinished.lookWhile })
const pendingWrites = computed(() => cull.pendingFlags.value + cull.waitingSteps.value + sidecars.held.value + rotation.pending.value + edit.pending.value)
jobs.register(moving.job)
const copy = useAppCopy({ api: props.copy, view: () => view.value, settings: () => settings.value, updateSettings, wait: waitSeconds(props.schedule), storage: props.storage, user: props.user(), toast: toast.show, error: toast.showError, openFolder: props.openFilesFolder, folderSet: () => folderSet.value, reload: () => reloadFolder(), flush: flushWrites, current: sidecarFlow.sync.current }, jobs)
useLeaveGuard(() => deleteJob.starting.value || moving.busy.value || edit.pasteJob.active.value || pendingWrites.value > 0)
const leavePrompt = useLeavePrompt(() => pendingWrites.value, { flush: flushWrites, failures: () => cull.writesFailed.value, finishOpen: edit.finishOpen })
const home = useFoldersHome(props.library, { roots: () => (settingsSettled.value ? settings.value.libraryRoots : null), flush: flushWrites, toastError: toast.showError, folderSet: () => folderSet.value, listing: () => recent.listing.value, positionOf: recent.positionOf, positions: () => recent.counted.value, refreshPositions: recent.refresh, onPageShow: props.onPageShow, openPosition: openRecent, openSet: openFolderSetAnew, saveRoots: (libraryRoots) => updateSettings({ libraryRoots }), includeSubfolders: () => settings.value.foldersIncludeSubfolders, setIncludeSubfolders: (on) => updateSettings({ foldersIncludeSubfolders: on }), hideDone: () => settings.value.foldersHideDone, setHideDone: (on) => updateSettings({ foldersHideDone: on }), now: props.now, toast: toast.show, setFlags: cull.setFlags, shareRows: cull.takeFolderRows, setPageView: cull.setPageView, moveAll: () => moving.open(pictures.value), openFirstUndecided: () => openFirstUndecided(view.value, cull.decidedOf, openLoupe) })
const sections = useSubtreeSections({ listEntries: props.listEntries, pairing: () => cull.pairing.value, compareNames: cull.compareNames, sectioned: () => cull.sectioned.value, stop: recent.cancel, openEmpty: cull.openSectioned, append: cull.append })
const browsePosition = useBrowsePosition({ folderSet: () => folderSet.value, pageView: () => cull.pageView.value, hidden: () => home.shown.value, shown: shownFile, viewState: viewStateApi.loadViewState, save: (position) => viewStateApi.saveViewState({ browse_position: position }), schedule: props.schedule, onPageHide: props.onPageHide })
/** Whether a folder set is on its way to open. */
const openingSet = () => leavePrompt.switching() || recent.listing.value
const browseTree = useBrowseTree({ roots: () => home.roots.value, rows: () => home.rows.value, read: () => (!home.settled.value ? FOLDER_TREE_READ.READING : home.failed.value || home.scanState.value === FOLDER_SCAN.FAILED ? FOLDER_TREE_READ.FAILED : FOLDER_TREE_READ.READ), folderSet: () => folderSet.value, pageView: () => cull.pageView.value, setPageView: cull.setPageView, openSet: switchFolderSet, announce: statusRegion.announce, flush: flushWrites, fetchPage: props.searchPage, location: props.location, uncover: home.hide, scanning: () => home.scanState.value === FOLDER_SCAN.RUNNING, showFolders: () => leavePrompt.request(home.back), ready: () => settingsSettled.value && (home.roots.value.length === 0 || home.state.value === 'failed' || (home.state.value === 'ready' && home.updating.value === null)), toast: toast.show, stored: browsePosition.stored, focusOf: browsePosition.focusOf, pictures: () => view.value, reveal: (index) => grid.value?.reveal(index), openLoupeAt: resume.resumeAt, closeLoupe: () => (loupe.value = null), folderMode: () => cull.pairing.value.folderMode, openSections: (node) => leavePrompt.switchFolder(() => Promise.resolve(sections.open(node))), pairing: () => cull.pairing.value, narrow: cull.narrow, opening: openingSet })
const stepFolder = useFolderStep({ step: browseTree.step, loupe, view: () => view.value })
/** Steps to the next folder that is not done, for the end card, the end row and Alt+Shift+Down. */
const stepOpenFolder = useFolderStep({ step: browseTree.stepOpen, loupe, view: () => view.value })
const cleanup = useLibraryCleanup(props.rejects, props.raws, { toastError: toast.showError, start: deleteJob.start, refresh: home.refreshQuietly, listing: folderPictures, seed: sidecarFlow.sync.seed, toast, openTrashBin: props.openTrashBin })
deleteJob.connect({ flush: flushWrites, takeOut: deleting.takeOut, ended: deleting.ended, restored: deleting.restored, refresh: home.refreshQuietly })
const finishedCard = useFinishedCard({ pictures: () => pictures.value, decisionOf: cull.decisionOf, flush: flushWrites, check, start: deleteJob.start, folderMode: () => cull.pairing.value.folderMode, keepRaws: props.raws.keepRaws, toastError: toast.showError, home, capped: () => cull.capped.value !== null, rejected: () => deleting.rejected.value.length, originalsProtected, session: cullFinished, deleting })
const gridDone = useGridDone({ folderSet: () => folderSet.value, rows: () => home.rows.value, progress: () => progress.value, cut: () => cull.capped.value !== null, marking: () => home.marking.value, markDone: home.markDone, reopen: home.reopen, tree: () => browseTree.tree.value, markAllDone: home.markAllDone, reopenAll: home.reopenAll, cull: home.cull, step: () => stepOpenFolder(1), pageView: () => cull.pageView.value })
recent.refresh()
watch(pickerOpen, (open) => open && home.refreshCounts())
const { copy: immichCopy, immich, shown: immichShown, opened, openedStatus, onlyOffer, cull: immichCull, resume: immichResume, write: immichWrite, albums: immichAlbums, album: immichAlbum, albumView: immichAlbumView, openAlbum, openConnection, checkOpened } = useImmichApp({ source: props.immich, cull: props.immichCull, albums: props.immichAlbums, positions: props.immichPositions, write: props.immichWrite, storage: props.storage, viewState: viewStateApi, now: props.now, toast, originalsProtected, copy: props.immichCopy && { api: props.immichCopy, storage: props.storage, user: props.user(), now: props.now, listFolders: listCountedFolders, register: jobs.register } })
const immichOnly = useImmichOnly({ stored: () => (settingsSettled.value ? settings.value.immichOnly : null), offer: () => onlyOffer.value, store: (chosen) => updateSettings({ immichOnly: chosen }), chooseSource: immich.choose, folderSet: () => folderSet.value, idle: () => folderSet.value === null && !recent.listing.value, pickerOpen })
const HIDDEN_KEYS = { immich: withoutEditKeys(immichHiddenKeys()), folder: originalsProtected ? protectedHiddenKeys() : undefined }
const gridKeys = gridHotkeys({ grid: () => grid.value, view: () => view.value, selection, common: cull.common, decide, seriesOf: () => cull.seriesOf.value, pickRest, notInSeries: () => toast.show(notInSeriesHint()), toggleFiltersOff: cull.toggleFiltersOff, openLoupe, openTags: tagEntry.open, headerShown, filtersOpen, search: browseTree.search, toggleFullscreen: () => props.toggleFullscreen(document.documentElement) })
const resultKeys = () => searchHotkeys({ shown: () => browseTree.search.showing.value, overResults: () => loupe.value !== null && loupeOpening.overResults.value, loupe: () => loupeScreen.value?.loupe?.hotkeys, grid: () => grid.value, view: () => browseTree.search.filtered.value, selection: browseTree.search.selection, common: cull.common, decide, openLoupe: (index) => loupeOpening.openResults(index, browseTree.search.paged), filtersOpen, toggleFiltersOff: browseTree.search.filterChoice.toggleFiltersOff, search: browseTree.search, openTags: tagEntry.open, toggleFullscreen: () => props.toggleFullscreen(document.documentElement), undo, redo, shortcuts: toggleShortcuts })
watch([browseTree.search.pictures, browseTree.search.access], ([found, access]) => cull.adopt(found, access))
const pictureUrl = folderImageUrl(folderPictures)
const modes = useAppModes({ cull, recent, browseTree, browsePosition, loupe: loupeOpening, grid: () => grid.value, immich: () => immichShown.value, away: () => home.shown.value || pageShown.value, groupView: () => loupeScreen.value?.groupShown ?? false, closePages, openRecent, showFolders: () => leavePrompt.request(leaveToFolders), toast: toast.show })
provideCullContext({ cull, rotation, staleSidecarOf: (picture) => isListingPicture(picture) && pictureState(picture, sidecarFlow.sync.rows.value).staleSidecar, selection, decide, decideSaying, undoSaying, clearFlags, reduceSeries, xmpExport, editSeries: editSelection, deleting, moving, copying: copy.flow, downloading, resume, seriesCompare, unsaved: sidecars.waiting, saves: { pending: computed(() => cull.savingFlags.value + cull.waitingSteps.value + sidecars.held.value + rotation.pending.value + edit.pending.value), notSaved: cull.writesNotSaved }, tagEntry, headerShown, home: { fromList: home.fromList, back: home.back, done: gridDone }, folderTree: { ...browseTree, step: stepFolder, stepOpen: () => stepOpenFolder(1), focus: browsePosition.focus }, sections, openLoupe, openSettings: () => openSettings(), loupe: loupeOpening, restOffer, toast: toast.show, toastError: toast.showError, flagApi: props.flags, settings, updateSettings, viewState, storage: props.storage, imageUrl: pictureUrl, loads: images.loads, originalsProtected, lookalikeRemoval: duplicates.forLoupe(cull, loupe), modes })
/** Whether the Browse tree holds the folder, so the address may name it (BROWSE-006.12). */
const browsable = (path: string) => home.roots.value.length > 0 && isInsideRoots(home.roots.value, path)
const source = useFolderSetOpening(props.location, { folderSet: () => folderSet.value, hidden: () => home.shown.value, away: () => home.shown.value || pageShown.value || immichShown.value, browsable, opening: openingSet, shownFileId: shownFile, pageView: () => cull.pageView.value, search: { address: () => browseTree.search.address.value, aside: () => browseTree.search.away.value, written: browseTree.search.written }, openSearch: browseTree.openSearch, leaveResults: browseTree.leaveResults, openBrowse: (address) => browseTree.openAddress(address).then((set) => leavePrompt.answered().then(() => set)), open: cull.open, list: recent.list, openPosition: recent.open, settleSteps: cull.flushSteps, offer: resume.offer, resumeAt: resume.resumeAt, resume: resume.resume, showCull: () => void (cull.pageView.value === CULL_VIEW || cull.setPageView(CULL_VIEW)), leave: () => {
	pickerOpen.value = false
	home.hide()
}, choose: (target) => (target === BROWSE_VIEW || target === CULL_VIEW ? modes.choose(target) : target === 'similarity' || target === 'orphaned-sidecars' || target === 'duplicates' || target === 'selection-folders' ? openPage(target) : target === 'folder-picker' ? (pickerOpen.value = true) : openSettingsTarget(target)) })
watch(folderSet, closePages)
const { putBack } = source.restoreEntry
useCullBack({ listen: props.onHashChange, hash: () => props.location.read(), current: () => (home.shown.value ? null : folderSet.value), restoring: () => source.restoreEntry.running() || openingSet(), leave: (stay) => leavePrompt.request(home.back, stay), stay: putBack, enterBrowse: (address) => leavePrompt.request(() => source.restoreEntry.browse(address), putBack), reenter: browseTree.reenter, enterSearch: (address) => leavePrompt.afterEdit(() => source.restoreEntry.search(address), putBack), enter: (named) => leavePrompt.request(() => source.restoreEntry.cull(named), putBack), show: (view) => void (view === cull.pageView.value || modes.toggle()) })
/** Lists the open folder set again (DECISIONS-002.18), with `inPlace` never leaving another screen. */
function reloadFolder(inPlace = false) {
	source.reload(inPlace)
}
/** Stops an opening folder set and shows the folders; the screen alone stops nothing, as a Recent link empties the address (LISTING-003.29). */
function leaveToFolders() {
	recent.cancel()
	home.back()
}
/** Opens a folder set under *Recent* at its resume position (BROWSE-002). */
function openRecent(position: ResumePosition) {
	return source.openRecent(position)
}
/** Lists the folder set and opens it with its resume offer. */
function openFolderSetAnew(set: FolderSet) {
	return source.openAt(set, null)
}
/** Opens another folder set once the waiting writes answered, asking only when one failed (XMP-008.24, .26). */
function switchFolderSet(set: FolderSet) {
	return leavePrompt.switchFolder(() => openFolderSetAnew(set))
}
const whatsNew = useAppWhatsNew({ release: props.whatsNew, viewState: viewStateApi, dialogs, home, folderSet: () => folderSet.value, strips: [deleteJob, copy.job, ...edit.strips], cleanup, covered: () => !immichOnly.started.value || immichShown.value || pageShown.value || pickerOpen.value || leavePrompt.asking.value || toast.detailed.value !== null || moveRecord.notice.value !== null || moveRecord.report.value !== null })
useHotkeys(() => {
	if (pickerOpen.value || dialogs.holdsKeys() || tagEntry.targets.value !== null || deleting.dialog.value !== null || deleteJob.asking.value !== null || cullFinished.numbers.value !== null || sidecarFlow.open.value || moving.pictures.value !== null || moving.report.value !== null || copy.flow.pictures.value !== null || selectionFolders.viewer.shown.value !== null) {
		return null
	}
	if (immichShown.value && !shortcutsOpen.value) {
		return { undo: immichCull.undo, redo: immichCull.redo, shortcuts: toggleShortcuts, ...immichScreen.value?.hotkeys() }
	}
	if (shortcutsOpen.value || folderSet.value === null || immichShown.value || home.shown.value) {
		return { shortcuts: toggleShortcuts, ...(home.shown.value && !shortcutsOpen.value && !immichShown.value && { search: browseTree.searchFromFolders, close: whatsNew.escape }) }
	}
	if (seriesCompare.open.value) {
		return { undo, redo, shortcuts: toggleShortcuts, ...(seriesScreen.value?.hotkeys() ?? seriesCompare.hotkeys) }
	}
	const files = fileKeys({ originalsProtected, deleting, moving, copying: copy.flow, selected: () => selected.value, focused: () => grid.value?.focusedIndex() ?? 0, shown: () => (loupe.value === null ? null : toRaw(loupe.value.pictures[loupe.value.index]) ?? null), toast: toast.show })
	return resultKeys() ?? { undo, redo, shortcuts: toggleShortcuts, ...files, download: () => downloading.downloadShown(selected.value, () => grid.value?.focusedIndex() ?? 0), 'previous-folder': () => stepFolder(-1), 'next-folder': () => stepFolder(1), 'done-next-folder': gridDone.markDoneAndStep, 'toggle-view': modes.toggle, ...(loupe.value === null ? { ...gridKeys, compare: seriesCompare.start, 'file-names': () => updateSettings({ showFileNames: !settings.value.showFileNames }), search: browseTree.search.openField } : loupeScreen.value?.loupe?.hotkeys) }
}, () => settings.value.viKeys)
</script>

<template>
	<AppLayout
		:items="recent.items.value"
		:storage="props.storage"
		:settled="immichOnly.started.value && !recent.listing.value && !cull.countSettling.value"
		:writesPending="pendingWrites > 0"
		:hintYear="yearReviewHint.year.value"
		:source="immich.source.value"
		:offersImmich="immich.offered.value"
		:connections="connectionLines(immich.connections.value, immich.statusOf)"
		:connectionId="opened?.id ?? null"
		:albums="immichAlbums"
		:albumId="immichAlbum"
		:inAppPages="IN_APP_PAGES"
		:jobs="jobs"
		:modes="modes.navigation.value"
		@openPage="openPage"
		@chooseSource="immich.choose"
		@openConnection="openConnection"
		@openAlbum="openAlbum"
		@connectionDetails="connectionOpen = true"
		@closeHint="yearReviewHint.close()"
		@chooseView="modes.choose"
		@openFolders="closePages(); leavePrompt.request(leaveToFolders)"
		@chooseFolders="pickerOpen = true"
		@openRecent="openRecent"
		@openSettings="openSettings($event)">
		<WhatsNewCard v-bind="whatsNew.notice.value" />
		<MoveInterrupted :record="moveRecord" :folderSet="folderSet" />
		<JobStrip :job="deleteJob" :container="loupe !== null ? '.photo-loupe' : undefined" />
		<CopyStrip :job="copy.job" />
		<JobStrip v-for="strip in edit.strips" :key="strip.job.kind" :job="strip" />
		<FoldersHome
			v-show="immichOnly.started.value && home.shown.value && !immichShown && !pageShown"
			:home="home"
			:rejects="cleanup.rejects"
			:raws="cleanup.raws"
			:listFolders="listCountedFolders"
			:originalsProtected="originalsProtected"
			v-bind="{ folderDelete: cleanup.folderDelete, organise: selectionFolders.folderMenu }" />
		<SimilarityView
			v-if="similarity.shown.value"
			:run="similarity.run"
			:listFolders="listCountedFolders"
			:roots="settings.libraryRoots"
			@back="similarity.close()" />
		<OrphanedSidecarsView
			v-else-if="orphaned.shown.value"
			:run="orphaned.run"
			:listFolders="listCountedFolders"
			:roots="settings.libraryRoots"
			:protectedOriginals="originalsProtected"
			@back="orphaned.close()" />
		<DuplicatesView v-else-if="duplicates.shown.value" v-bind="duplicates.view.value" @back="duplicates.close()" />
		<SelectionFoldersView v-else-if="selectionFolders.shown.value" v-bind="selectionFolders.view" />
		<ImmichScreen
			v-else-if="immichShown && openedStatus?.state === 'ok'"
			ref="immichScreen"
			:cull="immichCull"
			v-bind="immichAlbumView"
			:resume="immichResume"
			:write="immichWrite"
			:copy="immichCopy"
			:settings="settings"
			:storage="props.storage"
			:viewState="viewState"
			:tileSize="tileSize"
			:toggleFullscreen="props.toggleFullscreen"
			@update:tileSize="cull.setTileSize"
			@updateSettings="updateSettings"
			@toast="toast.show($event.message, $event.action)"
			@leaveAlbum="openAlbum(null)" />
		<ImmichState
			v-else-if="immichShown"
			:connection="opened"
			:status="openedStatus"
			@retry="checkOpened"
			@details="connectionOpen = true" />
		<template v-else-if="home.shown.value" />
		<BrowsePane v-else-if="recent.listing.value || folderSet !== null" :flow="browseTree">
			<GridSkeleton
				v-if="recent.listing.value"
				class="honeycomb__grid"
				:tileSize="tileSize"
				:progress="recent.openProgress.value"
				@stop="leaveToFolders" />
			<GridScreen v-else ref="gridScreen" />
		</BrowsePane>
		<ListFailedState
			v-else-if="recent.failed.value"
			:text="recent.failed.value.text"
			@retry="recent.failed.value.retry()"
			@chooseFolder="recent.dismissFailure(); pickerOpen = true" />
		<NoFolderState v-else @chooseFolder="pickerOpen = true" />
		<FolderPicker
			v-if="pickerOpen && immichOnly.started.value"
			:current="folderSet"
			:immichOnly="onlyOffer ?? 'asked'"
			:listFolders="listCountedFolders"
			:listEntries="props.listEntries"
			:roots="settings.libraryRoots"
			:includeSubfolders="settings.foldersIncludeSubfolders"
			:originalsProtected="originalsProtected"
			:pairing="cull.pairing.value"
			:recent="recent.items.value"
			@confirm="source.confirm"
			@openRecent="openRecent"
			@update:includeSubfolders="(on) => updateSettings({ foldersIncludeSubfolders: on })"
			@immichOnly="immichOnly.choose"
			@cancel="pickerOpen = false" />
		<CullDialogs
			v-if="folderSet !== null"
			:deleting="deleting"
			:moving="moving"
			:seriesRejects="cull.rejectedWithSeries.value"
			:copying="copy.flow"
			:roots="settings.libraryRoots"
			:sidecars="sidecarFlow"
			:folderSet="folderSet"
			:folders="folders"
			:listFolders="listCountedFolders"
			:imageUrl="pictureUrl"
			:permanentDelete="permanentDelete"
			:container="loupe !== null ? '.photo-loupe' : undefined"
			:held="loupe !== null && !viewState.gestureGuideSeen.value" />
		<LeaveCullDialog
			v-if="leavePrompt.asking.value"
			:failed="leavePrompt.failed.value"
			@cancel="leavePrompt.cancel"
			@confirm="leavePrompt.confirm" />
		<CullFinished v-if="cullFinished.numbers.value !== null" :numbers="cullFinished.numbers.value" v-bind="finishedCard" />
		<SeriesCompareScreen ref="seriesScreen" />
		<SettingsDialog
			v-model:open="settingsOpen"
			:section="settingsSection"
			:settings="settings"
			:gestureGuideSeen="viewState.gestureGuideSeen.value"
			:originalsProtected="originalsProtected"
			:listFolders="listCountedFolders"
			v-bind="{ ...dialogs.settingsActions, admin: isAdmin, check: home.check, releases: whatsNew.releases }"
			@update="updateSettings"
			@showGestureGuide="viewState.showGestureGuide" />
		<ImmichConnectionDialog
			v-if="connectionOpen && opened !== null"
			:connection="opened"
			:status="openedStatus"
			@test="checkOpened"
			@close="connectionOpen = false" />
		<ToastDetails v-if="toast.detailed.value !== null" :detailed="toast.detailed.value" @close="toast.closeDetails" />
		<Teleport to="body">
			<LoupeScreen ref="loupeScreen" />
			<TagEntry
				v-if="tagEntry.targets.value !== null"
				:targets="tagEntry.targets.value.map(cull.tags.tagsOf)"
				:known="cull.tags.known.value"
				:container="overlayScreen"
				@change="tag($event, tagEntry.targets.value!)"
				@close="tagEntry.close" />
			<ShortcutSheet
				v-if="shortcutsOpen"
				:container="overlayScreen"
				:hidden="immichShown ? HIDDEN_KEYS.immich : HIDDEN_KEYS.folder"
				@close="shortcutsOpen = false" />
			<UndoToast
				:toast="toast.current.value"
				:top="overlayScreen !== undefined"
				v-bind="toast.listeners" />
		</Teleport>
		<template #outside>
			<AppTooltip :container="overlayScreen" :schedule="props.schedule" />
		</template>
	</AppLayout>
</template>

<style scoped src="./app.css" />
