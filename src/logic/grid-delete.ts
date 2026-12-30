// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Flag } from './decision.ts'
import type { QueuedPicture } from './delete-queue.ts'
import type { ListingEntry } from './listing.ts'
import type { FolderMode, Picture } from './pairing.ts'

import { filesOf } from './delete-summary.ts'
import { parseFileName } from './file-name.ts'
import { queuedRaw } from './library-raws.ts'
import { memberIds, SEPARATE_SUBFOLDERS } from './pairing.ts'

/** The whole picture as the delete run takes it: a reject, or with `flag` a photo the user chose, showing that flag (DELETE-002.49, ADR 0138). */
export function queuedWhole(picture: Picture<ListingEntry>, flag?: Flag): QueuedPicture {
	const files = filesOf(picture)
	return {
		id: memberIds(picture)[0]!,
		folder: picture.folder,
		files: files.map(({ entry }) => ({ fileId: entry.fileId, etag: entry.etag })),
		bytes: files.reduce((sum, { entry }) => sum + entry.size, 0),
		...(flag === undefined ? {} : { flag }),
	}
}

/** The RAW of an open cull's pair as the run takes it, with the subfolder names its JPEG may lie in (DELETE-001.27). */
export function queuedCullRaw(picture: Picture<ListingEntry>, mode: FolderMode): QueuedPicture | null {
	const queued = queuedRaw(picture, picture.folder)
	return queued === null || mode.kind !== SEPARATE_SUBFOLDERS ? queued : { ...queued, subfolders: [mode.rawSubfolder, mode.renderedSubfolder] }
}

/** The name of every file of the pictures, for the run's panel and warning. */
export function fileNames(pictures: readonly Picture<ListingEntry>[]): Map<number, string> {
	return new Map(pictures.flatMap(filesOf).map(({ entry }) => [entry.fileId, parseFileName(entry.path).name]))
}
