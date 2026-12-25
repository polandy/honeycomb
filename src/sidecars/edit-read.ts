// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditRead } from '../logic/edit/crs.ts'
import type { KnownBy } from '../logic/known-sidecars.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { KnownSidecar, SidecarFailureReason, SidecarLookupAnswer } from '../logic/sidecar-sync.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { XmpPacket } from '../logic/xmp/model.ts'

import { memberIds } from '../logic/pairing.ts'
import { isRawSidecar, targetsOf, UNREACHABLE, writeLookups } from '../logic/sidecar-sync.ts'
import { isNewer, sidecarValues } from '../logic/xmp/decision.ts'
import { sidecarEdit } from '../logic/xmp/edit-merge.ts'
import { EMPTY_PACKET, XmpError } from '../logic/xmp/model.ts'
import { readXmp } from '../logic/xmp/parse.ts'

type Known = KnownBy<KnownSidecar>
type Lookup = (fileIds: readonly number[]) => Promise<SidecarLookupAnswer[]>
type Log = Record<'warn' | 'error', (message: string, context: Record<string, unknown>) => void>
/** A sidecar with its bytes, or why it was not read; an unknown time counts as the newest. */
type Source = { readonly mtime: number, readonly ofRaw: boolean } & ({ readonly bytes: Uint8Array } | { readonly failed: SidecarFailureReason })

/** The lookup's answer for a deleted sidecar. */
const GONE: SidecarLookupAnswer['result'] = 'notFound'

/** A read of the sidecars as the server holds them, of `paths` only when given. */
export interface FreshRead {
	readonly paths?: ReadonlySet<string> | undefined
}

/** The edit of the picture's newest sidecar, a tie going to the RAW member's; neutral without sidecars, `failed` when the newest one cannot be read (XMP-003.59). */
export async function readPictureEdit(picture: Picture<ListingEntry>, photo: Omit<EditWrite, 'settings'>, known: () => Known, lookup: Lookup, log: Log): Promise<{ read: EditRead, orientation?: number } | { failed: SidecarFailureReason }> {
	const answers = await lookUp(writeLookups(picture, known()), lookup, log)
	// Asked again: a save may have landed while the lookup ran.
	return editOf(picture, photo, sourcesOf(picture, known(), answers), log)
}

/** The edit as the server holds it, whose bytes `remember` keeps for the write after; a sidecar not read fails it, a save made meanwhile counts, and a deleted one only the listing lacks is gone (EDIT-006.12). */
export async function readServerEdit(picture: Picture<ListingEntry>, photo: Omit<EditWrite, 'settings'>, { paths }: FreshRead, known: () => Known, lookup: Lookup, remember: (path: string, sidecar: Omit<KnownSidecar, 'members'> | null) => void, log: Log): Promise<{ read: EditRead, orientation?: number } | { failed: SidecarFailureReason }> {
	const before = known()
	const asked = targetsOf(picture, before, paths).flatMap(({ fileId }) => fileId ?? [])
	const answers = await lookUp(asked, lookup, log)
	const listed = new Set(picture.sidecars.map(({ path }) => path))
	const sources: Source[] = []
	// Asked again: a save may have landed while the lookup ran.
	for (const { path, fileId, saved } of targetsOf(picture, known(), paths)) {
		const ofRaw = isRawSidecar(picture, path)
		if (saved !== null && known().get(path) !== before.get(path)) {
			sources.push({ mtime: saved.mtime, ofRaw, bytes: saved.bytes })
			continue
		}
		if (fileId === null) {
			continue
		}
		const answer = answers.get(fileId)
		if (answer?.result === GONE) {
			remember(path, null)
			if (!listed.has(path)) {
				continue
			}
		}
		if (answer === undefined || !('bytes' in answer)) {
			return { failed: answer?.result ?? UNREACHABLE }
		}
		const { etag, size, mtime, bytes } = answer
		remember(path, { fileId, saved: { etag, size, mtime, bytes } })
		sources.push({ mtime, ofRaw, bytes })
	}
	return editOf(picture, photo, sources, log, true)
}

/** The edit the newest source states; `asStated` reads it in the orientation that source states. */
function editOf(picture: Picture<ListingEntry>, photo: Omit<EditWrite, 'settings'>, sources: readonly Source[], log: Log, asStated = false): { read: EditRead, orientation?: number } | { failed: SidecarFailureReason } {
	const newest = sources.reduce<Source | null>((winner, source) => (winner === null || isNewer(source, winner) ? source : winner), null)
	if (newest !== null && 'failed' in newest) {
		return { failed: newest.failed }
	}
	let packet: XmpPacket
	try {
		packet = newest === null ? EMPTY_PACKET : readXmp(newest.bytes)
	} catch (error) {
		if (!(error instanceof XmpError)) {
			throw error
		}
		return { failed: error.reason }
	}
	const orientation = (asStated ? sidecarValues(packet).orientation : null) ?? photo.orientation
	const read = sidecarEdit(packet, photo.size, photo.source, orientation)
	if (read.invalid.length > 0) {
		log.warn('A sidecar holds edit settings that cannot be read; they count as not set', { fileIds: memberIds(picture), properties: read.invalid })
	}
	return orientation === photo.orientation ? { read } : { read, orientation }
}

/** The picture's sidecars, the bytes honeycomb saved in this visit before the looked-up ones. */
function sourcesOf(picture: Picture<ListingEntry>, known: Known, answers: ReadonlyMap<number, SidecarLookupAnswer>): Source[] {
	const listed = new Map(picture.sidecars.map(({ path, mtime }) => [path, mtime]))
	return targetsOf(picture, known).filter(({ fileId }) => fileId !== null).map(({ path, fileId, saved }): Source => {
		const ofRaw = isRawSidecar(picture, path)
		const answer = answers.get(fileId!)
		if (saved !== null) {
			return { mtime: saved.mtime, ofRaw, bytes: saved.bytes }
		}
		if (answer !== undefined && 'bytes' in answer) {
			return { mtime: answer.mtime, ofRaw, bytes: answer.bytes }
		}
		return { mtime: listed.get(path) ?? Number.POSITIVE_INFINITY, ofRaw, failed: answer?.result ?? UNREACHABLE }
	})
}

/** The answers by file id; none, logged, when the request failed. */
async function lookUp(fileIds: readonly number[], lookup: Lookup, log: Log): Promise<Map<number, SidecarLookupAnswer>> {
	if (fileIds.length === 0) {
		return new Map()
	}
	try {
		const answers = await lookup(fileIds)
		return new Map(fileIds.map((fileId, index) => [fileId, answers[index]!]))
	} catch (error) {
		log.error('Could not look up the sidecars to read the edit', { error })
		return new Map()
	}
}
