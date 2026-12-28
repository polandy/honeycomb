// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyApi, LeftBehind } from '../api/index.ts'
import type { CullTagsApi } from '../cull/cull-tags.ts'
import type { FlagApi } from '../cull/flags-api.ts'
import type { DownloadApi } from '../download/download-flow.ts'
import type { DuplicatesApi } from '../duplicates/duplicates-run.ts'
import type { HashRunSeams } from '../hashes/hash-run.ts'
import type { MeasureImage, SaveQualityValues } from '../hashes/quality-values.ts'
import type { HashImage, SaveVisualHashes } from '../hashes/visual-hashes.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { TrashExpectation, TrashRequestFile, TrashResponseFile } from '../logic/trash-report.ts'
import type { MoveApi } from '../move/move-flow-context.ts'
import type { SelectionFoldersApi } from '../selection-folders/register.ts'
import type { LookupSeries, SaveSeries } from '../series/stored-series-run.ts'
import type { WarmPreviews } from '../shared/preview-warmer.ts'
import type { SidecarFlowApi } from '../sidecars/sidecar-flow.ts'
import type { OrphanedSidecarApi } from '../trash/orphaned-sidecars-run.ts'

import { addToOrphanedTrashJob, trashPictures as apiTrashPictures, warmPreviews as apiWarmPreviews, checkDownload, copyApi, dismissDuplicateGroup, dismissOrphanedTrashJob, downloadState, emptyCleanupFolders, imageUrl, listCleanups, listDuplicateGroups, listFolderPairs, listMissingVisualHashes, listOrphanedSidecars, loadDuplicateRun, loadPairRulePreview, loadTagList, lookupEmbeddedXmp, lookupSidecars, movePictures, orphanedTrashJobStatus, probeTargets, restoreCleanup, runOrphanedTrashJob, savePairRule, saveQualityValues, saveSidecars, saveVisualHashes, startDownload, startDuplicateRun, startOrphanedTrashJob, stopDuplicateRun, stopOrphanedTrashJob, trashCleanupFolder, trashDuplicates } from '../api/index.ts'
import { lookupFlags, saveFlags, saveSidecarEtags, takeOverFlags } from '../cull/flags-api.ts'
import { waitForDownload } from '../download/download-wait.ts'
import { browserHashWorkers } from '../hashes/hash-workers-run.ts'
import { measureInWorkers } from '../hashes/quality-values.ts'
import { hashInWorkers } from '../hashes/visual-hashes.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { SELECTION_FOLDERS_API } from '../selection-folders/register.ts'
import { lookupSeries, saveSeries } from '../series/series-api.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { browserNow } from '../sidecars/sidecar-flow.ts'
import { lookupXmpCache, saveXmpCache } from '../sidecars/xmp-cache-api.ts'

/** The page's one pool of workers, which hashes and measures (SERIES-006.15). */
const HASH_WORKERS = browserHashWorkers()

/** The seams of the cull: images, hashes, flags, series, sidecars, tags, trash, move and download. */
export interface CullSeams {
	warmPreviews?: WarmPreviews
	/** The URL of a preview tier, which the grid, the loupe and the series compare load. */
	imageUrl?: ImageUrlFor
	hashImage?: HashImage
	saveVisualHashes?: SaveVisualHashes
	measureImage?: MeasureImage
	saveQualityValues?: SaveQualityValues
	/** The hashes of the Similarity run over the chosen folders (SERIES-004). */
	similarityHashes?: HashRunSeams
	/** The server calls of the Duplicates page (DUPLICATES-003, DUPLICATES-004). */
	duplicates?: DuplicatesApi
	/** The server calls of the orphaned sidecars scan and trash (XMP-009). */
	orphanedSidecars?: OrphanedSidecarApi
	/** The server calls of the *Selection folders* module (ADR 0104). */
	selectionFolders?: SelectionFoldersApi
	flags?: FlagApi
	lookupSeries?: LookupSeries
	saveSeries?: SaveSeries
	trashPictures?: (pictures: readonly (readonly TrashRequestFile[])[], expect?: TrashExpectation | null, left?: LeftBehind | null) => Promise<TrashResponseFile[][]>
	sidecars?: SidecarFlowApi
	move?: MoveApi
	/** The server calls of *Copy…* (MOVE-006). */
	copy?: CopyApi
	download?: DownloadApi
	tags?: CullTagsApi
}

/** The cull seams the app uses in production. */
export const CULL_SEAMS = {
	warmPreviews: apiWarmPreviews,
	imageUrl,
	hashImage: hashInWorkers(HASH_WORKERS, imageUrl),
	saveVisualHashes,
	measureImage: measureInWorkers(HASH_WORKERS, imageUrl),
	saveQualityValues,
	similarityHashes: (): HashRunSeams => ({ listMissing: listMissingVisualHashes, hash: hashInWorkers(HASH_WORKERS, imageUrl), save: saveVisualHashes, wait: waitSeconds(browserSchedule), workers: HASH_WORKERS.size }),
	orphanedSidecars: (): OrphanedSidecarApi => ({ scan: listOrphanedSidecars, startJob: startOrphanedTrashJob, addJob: addToOrphanedTrashJob, runJob: runOrphanedTrashJob, jobStatus: orphanedTrashJobStatus, stopJob: stopOrphanedTrashJob, dismissJob: dismissOrphanedTrashJob, wait: waitSeconds(browserSchedule) }),
	duplicates: (): DuplicatesApi => ({
		groups: listDuplicateGroups,
		run: loadDuplicateRun,
		start: startDuplicateRun,
		stop: stopDuplicateRun,
		dismiss: dismissDuplicateGroup,
		folderPairs: { pairs: listFolderPairs },
		pairRule: { save: savePairRule, preview: loadPairRulePreview },
		cleanup: {
			merge: { lookupSidecars: (ids) => lookupSidecars(ids), lookupEmbeddedXmp: (ids) => lookupEmbeddedXmp(ids), saveSidecars: (items) => saveSidecars(items), saveFlags: (items) => saveFlags(items, browserSchedule), now: browserNow },
			trash: trashDuplicates,
			restore: restoreCleanup,
			emptyFolders: emptyCleanupFolders,
			trashFolder: trashCleanupFolder,
		},
		recentCleanups: { list: listCleanups, restore: restoreCleanup },
	}),
	selectionFolders: (): SelectionFoldersApi => SELECTION_FOLDERS_API,
	flags: (): FlagApi => ({ save: (items, options) => saveFlags(items, browserSchedule, options), lookup: (fileIds) => lookupFlags(fileIds, browserSchedule), takeOver: takeOverFlags, saveSidecarEtags }),
	lookupSeries,
	saveSeries,
	trashPictures: apiTrashPictures,
	sidecars: () => ({ lookupSidecars, lookupEmbeddedXmp, saveSidecars, lookupXmpCache, saveXmpCache, now: browserNow }),
	move: () => ({ probeTargets, movePictures }),
	copy: (): CopyApi => copyApi,
	download: () => ({ check: checkDownload, start: startDownload, wait: (ticket: string) => waitForDownload(async () => downloadState(ticket), browserSchedule) }),
	tags: () => ({ loadTagList }),
}
