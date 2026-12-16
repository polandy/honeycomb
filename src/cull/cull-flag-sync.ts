// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../logic/decision.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { XmpCacheRow } from '../logic/xmp-cache.ts'
import type { ShownDecisions } from './cull-core.ts'
import type { useCullFlags } from './cull-flags.ts'

import { FLAG_FIELDS, pictureDecision, UNDECIDED } from '../logic/decision.ts'
import { flagSync } from '../logic/flag-sync.ts'
import { memberIds } from '../logic/pairing.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** What a visit's sync reads of the open cull. */
export interface CullFlagSyncState {
	readonly decisions: ShownDecisions
	readonly writesThrough: (picture: Picture<ListingEntry>) => boolean
	readonly writeBack: boolean
}

/** Syncs the flags of the read pictures with their sidecars: takes over a flag changed in digiKam (also with the setting off), records the ETags that agree and writes the rest (ADR 0056). */
export function syncFlags(read: readonly Picture<ListingEntry>[], fromSidecars: { decided: { picture: Picture<ListingEntry>, decision: Decision }[], rows: ReadonlyMap<number, XmpCacheRow> }, flags: ReturnType<typeof useCullFlags>, sidecars: SidecarWrites, state: CullFlagSyncState) {
	const stated = new Map(fromSidecars.decided.map(({ picture, decision }) => [picture, decision]))
	// The listing is fresh on a visit, so it names every sidecar honeycomb created.
	const sync = flagSync(read.filter(state.writesThrough), { rows: fromSidecars.rows, stated: (picture) => stated.get(picture) ?? UNDECIDED, knownEtags: flags.knownEtags(), known: new Map(), writeBack: state.writeBack })
	const rows = sync.takenOver.flatMap(({ picture, flag }) => memberIds(picture).map((fileId) => ({ fileId, ...pictureDecision(picture, state.decisions.decided.value), ...flag })))
	if (rows.length > 0) {
		state.decisions.put(rows)
		fireAndLog(flags.save(rows), 'Could not save the taken-over flags')
	}
	flags.record(sync.etags)
	if (sync.plan.pictures.length > 0) {
		(sidecars.writeNow ?? sidecars.write)(sync.plan.pictures, (picture) => pictureDecision(picture, state.decisions.decided.value), FLAG_FIELDS, sync.plan.paths)
			.catch((error: unknown) => logger.error('Could not write the flags to the sidecars; the next visit writes them again', { error }))
	}
}
