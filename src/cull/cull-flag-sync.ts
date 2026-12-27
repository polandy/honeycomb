// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { XmpCacheRow } from '../logic/xmp-cache.ts'
import type { ShownDecisions } from './cull-core.ts'
import type { useCullFlags } from './cull-flags.ts'

import { FLAG_FIELDS, pictureDecision } from '../logic/decision.ts'
import { flagSync } from '../logic/flag-sync.ts'
import { memberIds } from '../logic/pairing.ts'
import { logger } from '../shared/logger.ts'

/** What a visit's sync reads of the open cull. */
export interface CullFlagSyncState {
	readonly decisions: ShownDecisions
	readonly writesThrough: (picture: Picture<ListingEntry>) => boolean
	readonly writeBack: boolean
	/** Whether the cull still shows the pictures read. */
	readonly isOpen: () => boolean
}

/** Syncs the flags of the read pictures with their sidecars: takes over a flag changed in digiKam (also with the setting off), records the ETags that agree and writes the rest; a picture whose take-over was not saved is left for the next visit (ADR 0056, XMP-003.62). */
export async function syncFlags(read: readonly Picture<ListingEntry>[], rows: ReadonlyMap<number, XmpCacheRow>, flags: ReturnType<typeof useCullFlags>, sidecars: SidecarWrites, state: CullFlagSyncState): Promise<void> {
	// The listing is fresh on a visit, so it names every sidecar honeycomb created.
	const sync = flagSync(read.filter(state.writesThrough), { rows, knownEtags: flags.knownEtags(), known: new Map(), writeBack: state.writeBack })
	const taken = new Set(sync.takenOver.map(({ picture }) => picture))
	const takenIds = new Set([...taken].flatMap(memberIds))
	const write = (pictures: Picture<ListingEntry>[]) => {
		if (pictures.length > 0) {
			(sidecars.writeNow ?? sidecars.write)(pictures, (picture) => pictureDecision(picture, state.decisions.decided.value), FLAG_FIELDS, sync.plan.paths)
				.catch((error: unknown) => logger.error('Could not write the flags to the sidecars; the next visit writes them again', { error }))
		}
	}
	flags.record(sync.etags.filter(({ fileId }) => !takenIds.has(fileId)))
	write(sync.plan.pictures.filter((picture) => !taken.has(picture)))
	if (taken.size === 0) {
		return
	}
	const takenRows = sync.takenOver.flatMap(({ picture, flag }) => memberIds(picture).map((fileId) => ({ fileId, ...pictureDecision(picture, state.decisions.decided.value), ...flag })))
	state.decisions.put(takenRows)
	const unsaved = await flags.saveTakenOver(takenRows)
	flags.record(sync.etags.filter(({ fileId }) => takenIds.has(fileId) && !unsaved.has(fileId)))
	if (state.isOpen()) {
		write(sync.plan.pictures.filter((picture) => taken.has(picture) && !memberIds(picture).some((fileId) => unsaved.has(fileId))))
	}
}
