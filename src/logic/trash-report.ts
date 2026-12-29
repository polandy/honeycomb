// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { PairingSettings, Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'

import { filesOf } from './delete-summary.ts'
import { pairPictures } from './pairing.ts'

/** Every result the trash endpoint gives for a file it left where it was (ADR 0013), each with its own words in `failureReason`. */
const SERVER_FAILURES = { notFound: true, changed: true, notPermitted: true, noTrashBin: true, tooLarge: true, locked: true, failed: true, skipped: true, decisionChanged: true, keeperChanged: true, notOrphaned: true, version: true } as const

/** Why the trash endpoint left a file where it was (ADR 0013). */
export type ServerTrashFailure = keyof typeof SERVER_FAILURES

/** Whether a result is one the trash endpoint gives for a file it left where it was. */
export function isServerTrashFailure(result: string): result is ServerTrashFailure {
	return Object.hasOwn(SERVER_FAILURES, result)
}

/** The reasons a delete names for a file its request left without an answer. */
export const TRASH_STOPS = { noAnswer: 'noAnswer', notSent: 'notSent', failed: 'failed', notAccepted: 'notAccepted', unreachable: 'unreachable', notStarted: 'notStarted', trashBinOff: 'trashBinOff', flagsSaving: 'flagsSaving', stoppedFirst: 'stoppedFirst', protected: 'protected' } as const

/** Why a file stayed: the server's reason, or that its request did not answer in time (it may have run), was never sent, was not accepted or never reached the server. */
export type TrashFailure = ServerTrashFailure | typeof TRASH_STOPS[keyof typeof TRASH_STOPS]

/** The failures of a file the trash bin would not keep, which the user may delete permanently (ADR 0036). */
export type UnkeptFailure = 'noTrashBin' | 'tooLarge'

/** The result of a file deleted for good. */
export const DELETED = 'deleted'

/** The results of a file that left its folder. */
export const MOVED_RESULTS: ReadonlySet<string> = new Set(['trashed', DELETED])

/** The result of a file whose photo was decided anew since the delete was confirmed. */
export const DECISION_CHANGED = 'decisionChanged'

/** The results of a file that stays because its picture is no longer rejected or changed. */
export const STAYED_RESULTS: ReadonlySet<string> = new Set<ServerTrashFailure>([DECISION_CHANGED, 'changed'])

/** The result of a file left in place because another file of its picture failed. */
export const SIBLING_SKIPPED = 'skipped'

/** One file of the trash request, with the ETag from the listing; `permanent` once the user confirmed deleting it for good. */
export interface TrashRequestFile {
	readonly fileId: PictureId
	readonly etag: string
	readonly permanent?: true
}

/** One file of the trash response; `result` is checked here. */
export interface TrashResponseFile {
	readonly fileId: PictureId
	readonly result: string
}

const FAILURES: ReadonlySet<string> = new Set(Object.keys(SERVER_FAILURES))

const UNKEPT: ReadonlySet<string> = new Set<UnkeptFailure>(['noTrashBin', 'tooLarge'])

/** The reason a server gave for a file it left in place, or `failed` for one this client does not know. */
export function serverFailure(result: string): ServerTrashFailure {
	return FAILURES.has(result) ? result as ServerTrashFailure : 'failed' // cast: FAILURES holds only ServerTrashFailure
}

/** Whether a file's result says the trash bin would not keep it (ADR 0036). */
export function isUnkeptFailure(result: string): result is UnkeptFailure {
	return UNKEPT.has(result)
}

/** The pictures without the files; an affected picture is paired again from what is left, or dropped. */
export function withoutFiles(pictures: readonly Picture<ListingEntry>[], fileIds: ReadonlySet<number>, settings: PairingSettings) {
	const replaced = new Map<Picture<ListingEntry>, Picture<ListingEntry> | null>()
	const kept = pictures.flatMap((picture) => {
		const files = filesOf(picture)
		if (!files.some((file) => fileIds.has(file.entry.fileId))) {
			return [picture]
		}
		const again = pairPictures(files.map((file) => file.entry).filter((entry) => !fileIds.has(entry.fileId)), settings)
		replaced.set(picture, again[0] ?? null)
		return again
	})
	return { pictures: kept, replaced }
}

/** A snapshot of pictures after a delete, at what replaced the shown one or the next left; null when none is left. */
export function followReplaced<P>(pictures: readonly P[], index: number, replaced: ReadonlyMap<P, P | null>): { pictures: P[], index: number } | null {
	const follow = (picture: P): P | null => (replaced.has(picture) ? replaced.get(picture) ?? null : picture)
	const kept = (list: readonly P[]) => list.map(follow).filter((picture): picture is P => picture !== null)
	const left = kept(pictures)
	const before = kept(pictures.slice(0, index)).length
	return left.length === 0 ? null : { pictures: left, index: Math.min(before, left.length - 1) }
}
