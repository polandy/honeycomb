// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { FolderEnd } from '../browse/browse-tree-flow.ts'
import type { QualityOf } from '../hashes/quality-of.ts'
import type { PageView, ViewPreset } from '../logic/browse-preset.ts'
import type { ContextTarget, LoupeContext } from '../logic/context-line.ts'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { CountState, Decision, Flag } from '../logic/decision.ts'
import type { Attention, EndFacts, SeriesFigures } from '../logic/end-summary.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { EndDoneOffer } from '../logic/grid-done.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { LoupeCounter } from '../logic/immich-paging.ts'
import type { WriteState } from '../logic/immich-write-plan.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { LookalikeAnswer } from '../logic/lookalikes.ts'
import type { SourceCapabilities } from '../logic/opened-source.ts'
import type { TurnDirection } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Series } from '../logic/series.ts'
import type { Settings } from '../logic/settings.ts'
import type { Tag } from '../logic/tag.ts'
import type { Writability } from '../logic/writability.ts'
import type { ViewStateStore } from '../settings/view-state-flow.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { ObserveSize } from '../shared/observe-size.ts'
import type { Toast } from '../shared/toast.ts'
import type { LoupeStatus } from './loupe-status.ts'

/** The open folder's end for the loupe's end card, with its decided count (LOUPE-001.37). */
export interface LoupeFolderEnd extends FolderEnd {
	readonly decided: number
	readonly total: number
	/** Whether the decided count can be shown; final when absent (DECISIONS-002.26). */
	readonly count?: CountState | undefined
	/** The grid's *Mark done* offer for the folder; absent or null where it may not be marked (BROWSE-003.9). */
	readonly offer?: EndDoneOffer | null
	/** Whether the folder's *Mark done* write runs. */
	readonly busy?: boolean
	/** The open folder set's rejected, unflagged and picked photos, in *Cull* only (BROWSE-003.18). */
	readonly flags?: Readonly<Record<Flag, number>> | null
	/** The folders of a folder set the tree does not hold as one folder, for "End of n folders." (BROWSE-003.19). */
	readonly folders?: number | null
	/** The figures and open points of the card's summary region (BROWSE-003.21, .22). */
	readonly summary?: LoupeEndSummary | null
}

/** The end card's summary of the open folder set. */
export interface LoupeEndSummary {
	readonly facts: EndFacts
	readonly attention: readonly Attention[]
	/** Saves once more what was not saved; null or absent with nothing to save again (BROWSE-003.32). */
	readonly retry?: (() => void) | null
	/** The series of the folder set, null while their status is read; absent where none are offered (BROWSE-003.33). */
	readonly series?: SeriesFigures | null
	/** Opens the compare on the first series not done. */
	readonly openSeries?: () => void
}

/** The search the loupe shows the results of, for its count, folder line and end card (SEARCH-003.6, .16). */
export interface LoupeResults {
	readonly query: string
	readonly running: boolean
}

/** The view the loupe shows, for its mode label and ⋯ entry (BROWSE-002). */
export interface LoupeMode {
	readonly view: PageView
	readonly progress: { readonly decided: number, readonly total: number } | null
	/** Whether ⋯ offers the other view; search results offer none. */
	readonly switchable: boolean
}

/** What the loupe is given. */
export interface PhotoLoupeProps {
	/** The pictures the loupe pages through, the grid's order when it opened. */
	pictures: readonly Picture<SourceEntry>[]
	index: number
	/** The folder set of a folder source, for the info panel's Folder row. */
	folderSet?: FolderSet | undefined
	/** What the source offers beside deciding; everything unless given (IMMICH-002.17). */
	capabilities?: SourceCapabilities
	/** Decides nothing, so no first-use guide to culling is shown (SELFOLDERS-003.15). */
	viewOnly?: boolean
	/** The place against the source's own total, for a source that pages (IMMICH-002.9). */
	counter?: LoupeCounter | null
	/** Whether a download is being prepared, which disables its entries (DOWNLOAD-001.15). */
	downloadBusy?: boolean
	/** Whether the title row and filmstrip show the file kind; a source with its own badges turns it off (LOUPE-001.36). */
	fileKinds?: boolean
	decisionOf: (picture: Picture<SourceEntry>) => Decision
	/** Whether the picture counts as decided, by its flag unless given (SERIES-005.14). */
	decidedOf?: (picture: Picture<SourceEntry>) => boolean
	/** Each picture of a series mapped to its whole series, for the filmstrip's frame (LOUPE-001.19). */
	seriesOf?: ReadonlyMap<Picture<SourceEntry>, Series<Picture<SourceEntry>>>
	/** Whether no read or hash still to come can change the series (LOUPE-001.46); true where none does. */
	seriesSettled?: boolean
	/** The series members' quality values, for the *Sharpest* mark, the rank and the zoom onto the focus tile (SERIES-007). */
	qualityOf?: QualityOf
	/** The picture's tags for the info panel (TAGS-004.8). */
	tagsOf?: (picture: Picture<SourceEntry>) => readonly Tag[]
	writabilityOf?: (picture: Picture<SourceEntry>) => Writability
	/** Whether the picture's sidecar is stale next to its newer JPEG, for the info panel's warning (XMP-003.51). */
	staleSidecarOf?: (picture: Picture<SourceEntry>) => boolean
	/** Whether the picture's sidecars are not read yet, for the info panel (XMP-003.55). */
	sidecarsLoadingOf?: (picture: Picture<SourceEntry>) => boolean
	/** Whether an Immich photo is written, for the info panel's line; a source without it shows none (IMMICH-004.44). */
	writeStateOf?: (picture: Picture<SourceEntry>) => WriteState
	/** The picture whose sidecar save waits, shown as a ring in the title row (LOUPE-001.27). */
	unsaved?: Picture<SourceEntry> | null
	storage: BrowserStorage
	viewState: ViewStateStore
	settings: Settings
	/** The view the loupe opened from, which says whether it advances and swipes decide; the Cull view's unless given (BROWSE-002). */
	preset?: ViewPreset
	/** The shown view; a source without views passes none (BROWSE-002). */
	mode?: LoupeMode | null
	imageUrl?: ImageUrlFor
	decode?: (src: string) => Promise<void>
	schedule?: Schedule
	/** Looks up the copies and similar photos of a photo (LOUPE-005). */
	lookalikesOf?: (fileId: number) => Promise<LookalikeAnswer>
	toggleFullscreen?: (element: HTMLElement) => void
	devicePixelRatio?: number
	observeSize?: ObserveSize
	/** The open folder's end; past the last photo it shows the end card, none stops there (LOUPE-001.37). */
	folderEnd?: LoupeFolderEnd | null
	/** The search whose results the loupe pages through; null outside a search. */
	results?: LoupeResults | null
	/** Whether a step is left to take back; null where the loupe has no bar *Undo*, *Reject*, *Next* (LOUPE-002.21, .25). */
	undoable?: boolean | null
	/** How many photos of the open folder set are rejected and picked, for the title row in Cull (LOUPE-001.40). */
	flagCounts?: { readonly rejected: number, readonly picked: number } | null
	/** What the bar's status line says (LOUPE-002.26). */
	status?: LoupeStatus | null
	/** Where the photo comes from, for the context line under the title row; null shows none (LOUPE-001.41). */
	context?: LoupeContext | null
}

/** What the loupe emits. */
export type PhotoLoupeEmits = {
	'update:index': [index: number]
	/** The user asks for the other view (BROWSE-002). */
	switchView: []
	decide: [intent: DecisionIntent, picture: Picture<SourceEntry>]
	toast: [toast: Toast]
	allDecided: []
	move: []
	download: []
	/** The shown photo is turned a quarter to the left or right (LOUPE-004.1). */
	rotate: [picture: Picture<SourceEntry>, direction: TurnDirection]
	updateSettings: [patch: Partial<Settings>]
	tag: [picture: Picture<SourceEntry>]
	/** Opens the compare on the series with the picture active (LOUPE-001.25). */
	compareSeries: [series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>]
	/** Compares the shown picture with another of its series (SERIES-010.13). */
	compareTwo: [members: readonly Picture<SourceEntry>[], picture: Picture<SourceEntry>, other: Picture<SourceEntry>]
	/** Opens the group of the shown picture's copies and similar photos (LOUPE-001.44). */
	openLookalikes: [picture: Picture<SourceEntry>]
	/** Picks the shown picture and rejects the rest of its series (LOUPE-002.15). */
	pickRest: [series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>]
	/** Rejects the rest of the shown picture's series and leaves it unflagged (LOUPE-002.33). */
	rejectRest: [series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>]
	/** Opens the previous folder from the end card (BROWSE-003.17). */
	previousFolder: []
	/** Opens the next folder from the end card (BROWSE-003). */
	nextFolder: []
	/** The end card's *Mark done*, *Mark done and open next* and *Reopen* (BROWSE-003.9 to .11). */
	markDone: []
	markDoneNext: []
	reopen: []
	/** Whether the bar shows, which routes the flag feedback to its status line (LOUPE-002.26). */
	barShown: [shown: boolean]
	/** The bar's *Undo* (LOUPE-002.25). */
	undo: []
	/** The status line's *Try again* (LOUPE-002.29). */
	retry: []
	/** *Show in folder* over the search results (SEARCH-003.8). */
	showInFolder: []
	/** A segment of the context line leads to its level (LOUPE-001.41). */
	openContext: [to: ContextTarget]
	close: []
}
