// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyRequest } from '../api/immich-copy.ts'
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { CopyAnswer } from '../logic/immich-copy-queue.ts'
import type { SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'
import type { XmpTime } from '../logic/xmp/model.ts'
import type { CopyPicture } from './immich-copy-job.ts'

import { embeddedSourceOf } from '../logic/embedded-xmp.ts'
import { followsCopy } from '../logic/immich-copy-plan.ts'
import { IDENTICAL, PICTURE_FAILED } from '../logic/immich-copy-queue.ts'
import { CHANGED, SAVED } from '../logic/sidecar-sync.ts'
import { decidedOverEmbedded } from '../logic/xmp/embedded-start.ts'

/** What the copy of a JPEG alone asks of the server besides the copy, and the clock. */
export interface SidecarAfterCopy {
	readonly copy: CopyPicture
	readonly lookupEmbeddedXmp: (fileIds: readonly number[]) => Promise<EmbeddedXmpAnswer[]>
	readonly saveSidecars: (items: readonly SidecarSaveItem[]) => Promise<SidecarSaveAnswer[]>
	readonly now: () => XmpTime
}

/** Thrown when the photo was placed but its sidecar is not there, so it stays in Immich (IMMICH-008.29). */
export class SidecarNotWrittenError extends Error {}

/** The copy request that writes the sidecar of a JPEG alone after the copy, from what the placed file embeds, and then asks again, so the server records the copy (IMMICH-008.28). */
export function copyThenSidecar(api: SidecarAfterCopy): CopyPicture {
	return async (connectionId, request) => {
		const { picture, sidecar } = request
		if (sidecar === null || picture.sidecar === null || !followsCopy(picture.sidecar)) {
			return api.copy(connectionId, request)
		}
		const following: CopyRequest = { ...request, sidecar: null }
		const placed = await api.copy(connectionId, following)
		if (placed.awaitsSidecar === undefined) {
			return placed
		}
		const isWritten = await written(api, placed, placed.awaitsSidecar, sidecar)
		const recorded = await api.copy(connectionId, { ...following, sidecarWritten: isWritten })
		if (recorded.status === PICTURE_FAILED) {
			return recorded
		}
		if (recorded.status !== IDENTICAL || recorded.awaitsSidecar !== undefined) {
			throw new SidecarNotWrittenError(`The server found no whole sidecar after the copy: ${recorded.status}`)
		}
		return placed
	}
}

/** Whether the sidecar was written, false when another program's is there; any failure is a `SidecarNotWrittenError`. */
async function written(api: SidecarAfterCopy, placed: CopyAnswer, fileId: number, decided: string): Promise<boolean> {
	try {
		return await writeFollowing(api, placed, fileId, decided)
	} catch (error) {
		throw error instanceof SidecarNotWrittenError ? error : new SidecarNotWrittenError('The sidecar after the copy could not be written.', { cause: error })
	}
}

/** Creates the sidecar beside the placed file, or replaces one a broken write cut short; one another program created meanwhile stays, answered as false (IMMICH-008.29, .30). */
async function writeFollowing(api: SidecarAfterCopy, placed: CopyAnswer, fileId: number, decided: string): Promise<boolean> {
	const embedded = embeddedSourceOf((await api.lookupEmbeddedXmp([fileId]))[0])
	if ('failure' in embedded) {
		throw new SidecarNotWrittenError(`The embedded XMP of the copy could not be read: ${embedded.failure}`)
	}
	const bytes = decidedOverEmbedded(Uint8Array.from(atob(decided), (character) => character.charCodeAt(0)), embedded.packet, api.now())
	const path = ['', placed.folder, placed.files.at(-1)].filter((part, index) => index === 0 || part !== '').join('/')
	const [answer] = await api.saveSidecars([placed.replacesSidecar === undefined ? { path, bytes } : { ...placed.replacesSidecar, bytes }])
	if (answer?.result !== SAVED && answer?.result !== CHANGED) {
		throw new SidecarNotWrittenError(`The sidecar after the copy was not saved: ${answer?.result}`)
	}
	return answer.result === SAVED
}
