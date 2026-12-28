// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InjectionKey, Ref } from 'vue'
import type { FolderEnd } from '../browse/browse-tree-flow.ts'
import type { ModeFlow } from '../browse/mode-flow.ts'
import type { SubtreeSectionsFlow } from '../browse/subtree-sections-flow.ts'
import type { CopyFlow } from '../copy/copy-flow.ts'
import type { DownloadFlow } from '../download/download-flow.ts'
import type { GridDone } from '../folders/grid-done-flow.ts'
import type { useResume } from '../folders/resume.ts'
import type { useSelectionMode } from '../grid/selection-mode.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { LoadQueue } from '../logic/load-queue.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { Settings } from '../logic/settings.ts'
import type { useLoupeOpening } from '../loupe/loupe-opening.ts'
import type { LoupeRemovalContext } from '../loupe/take-out-of-cull.ts'
import type { MoveFlow } from '../move/move-flow.ts'
import type { SearchFlow } from '../search/search-flow.ts'
import type { useRestOffer } from '../series/rest-offer.ts'
import type { SeriesCompareFlow } from '../series/series-compare.ts'
import type { ViewStateStore } from '../settings/view-state-flow.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { useToast } from '../shared/toast.ts'
import type { Rotation } from '../sidecars/rotation-flow.ts'
import type { useXmpExport } from '../sidecars/xmp-export-flow.ts'
import type { DeleteFlow } from '../trash/delete-flow.ts'
import type { useCull } from './cull-flow.ts'
import type { FlagApi } from './flags-api.ts'
import type { useTagEntryTargets } from './tag-entry-targets.ts'
import type { useToastedDecisions } from './toasted-decisions.ts'

import { inject, provide } from 'vue'

/** What the cull's screens share: App provides it once instead of passing it down as props (ADR 0028). */
export interface CullContext {
	readonly cull: ReturnType<typeof useCull>
	readonly selection: ReturnType<typeof useSelectionMode<Picture<ListingEntry>>>
	readonly decide: ReturnType<typeof useToastedDecisions>['decide']
	/** A flag and an undo the loupe's status line says instead of a toast (LOUPE-002.25, .26). */
	readonly decideSaying: ReturnType<typeof useToastedDecisions>['decideSaying']
	readonly undoSaying: ReturnType<typeof useToastedDecisions>['undoSaying']
	readonly clearFlags: ReturnType<typeof useToastedDecisions>['clearFlags']
	readonly reduceSeries: ReturnType<typeof useToastedDecisions>['reduceSeries']
	/** Writing the picks and rejects to XMP files, with the count of files to write. */
	readonly xmpExport: ReturnType<typeof useXmpExport>
	/** The grid's *Series…* menu edits, with their toasts. */
	readonly editSeries: ReturnType<typeof useToastedDecisions>['editSelection']
	readonly deleting: Pick<DeleteFlow, 'rejected' | 'rawRemovable' | 'review' | 'removeRaws' | 'removeRawsOf' | 'rawRemovableOf' | 'summarise' | 'allDecided' | 'markOf' | 'queueFolders'>
	readonly moving: Pick<MoveFlow, 'open' | 'openShown' | 'blockedReason' | 'inFlight' | 'conflict'>
	/** *Copy…* and why it waits (MOVE-006.26). */
	readonly copying: Pick<CopyFlow, 'open' | 'blocked'>
	readonly downloading: DownloadFlow
	readonly resume: Pick<ReturnType<typeof useResume>, 'resumeName' | 'offered' | 'resume' | 'dismiss'>
	/** Whole, as the series compare screen binds nearly all of it. */
	readonly seriesCompare: SeriesCompareFlow<Picture<ListingEntry>>
	/** Whether the picture's sidecar states a decision its newer JPEG contradicts (XMP-003.51). */
	staleSidecarOf(picture: Picture<SourceEntry>): boolean
	/** The picture whose sidecar writes still wait (XMP-003.28). */
	readonly unsaved: Readonly<Ref<Picture<ListingEntry> | null>>
	/** The count of open writes and whether the last answered one was taken back (XMP-008.22). */
	readonly saves: { readonly pending: Readonly<Ref<number>>, readonly notSaved: Readonly<Ref<boolean>> }
	/** Turns the shown photo a quarter to the left or right (LOUPE-004.1). */
	readonly rotation: Pick<Rotation, 'rotate'>
	readonly tagEntry: Pick<ReturnType<typeof useTagEntryTargets>, 'open'>
	/** Whether the toolbar and the filter bar show above the grid. */
	readonly headerShown: Ref<boolean>
	/** Whether the cull was opened from *Folders*, going back to it (FOLDERS-007.14) and marking its folder done (FOLDERS-008.15). */
	readonly home: { readonly fromList: Readonly<Ref<boolean>>, back(): void, readonly done: GridDone }
	/** The folder tree beside the grid with the open folder's end and the step to its neighbour, absent where the page has none (BROWSE-001.1, BROWSE-003), where the grid's focus is noted (BROWSE-004), and its search. */
	readonly folderTree?: { readonly shown: Readonly<Ref<boolean>>, toggle(): void, openDrawer(): void, select(path: string): void, readonly end: Readonly<Ref<FolderEnd | null>>, step(direction: 1 | -1): void, stepOpen(): void, focus(fileId: PictureId): void, readonly search?: SearchFlow }
	/** The sections of a large subtree, each folder listed near the viewport; absent where the page has no tree (BROWSE-005). */
	readonly sections?: SubtreeSectionsFlow
	/** The view switch; absent where the page has no views (BROWSE-002). */
	readonly modes?: Pick<ModeFlow, 'toggle'>
	openLoupe(index: number): void
	openSettings(): void
	/** The open loupe: what it shows, paging, landing a compare in it and closing it. */
	readonly loupe: Pick<ReturnType<typeof useLoupeOpening>, 'shown' | 'overResults' | 'openResults' | 'page' | 'land' | 'close' | 'status'>
	/** Offers *Reject the other N* after a Pick in the loupe. */
	readonly restOffer: ReturnType<typeof useRestOffer<Picture<ListingEntry>>>
	readonly toast: ReturnType<typeof useToast>['show']
	/** An error toast, which stays until closed (APP-001.13). */
	readonly toastError: ReturnType<typeof useToast>['showError']
	/** The flag endpoints, for the loupe's group view that flags photos outside the folder set (LOUPE-005). */
	readonly flagApi: Pick<FlagApi, 'save' | 'lookup'>
	readonly settings: Readonly<Ref<Settings>>
	updateSettings(patch: Partial<Settings>): void
	readonly viewState: ViewStateStore
	readonly storage: BrowserStorage
	/** The URL of a preview tier of the opened source. */
	readonly imageUrl: ImageUrlFor
	/** The page's image requests, which the grid's tiles share with the background work (GRID-001.31). */
	readonly loads: LoadQueue
	/** Whether an admin protects the originals, which hides delete, *Remove RAWs* and move (ADR 0079). */
	readonly originalsProtected: boolean
	/** Moving the loupe group's copies to the trash bin: the duplicates cleanup, the hand-off to *Selection folders* and taking trashed files out of the cull (LOUPE-005); absent without Duplicates. */
	readonly lookalikeRemoval?: LoupeRemovalContext
}

const CULL_CONTEXT: InjectionKey<CullContext> = Symbol('honeycomb cull context')

/** Provides the context to the screens below the calling component. */
export function provideCullContext(context: CullContext): void {
	provide(CULL_CONTEXT, context)
}

/** The context a parent provided; throws when a screen is mounted without one. */
export function useCullContext(): CullContext {
	const context = inject(CULL_CONTEXT, null)
	if (context === null) {
		throw new Error('The cull context is missing: mount the screen below a component that provides it')
	}
	return context
}
