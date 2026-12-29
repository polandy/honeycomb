// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichSourceEntry } from '../logic/immich-asset.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ImmichCopy } from './immich-copy.ts'
import type { useImmichCull } from './immich-cull.ts'

/** Whether the grid's entry is an Immich asset. */
function isImmichEntry(entry: SourceEntry): entry is ImmichSourceEntry {
	return 'asset' in entry
}

/** Whether the picture's copy is in Nextcloud and it is still in Immich (IMMICH-009.17). */
export function inNextcloudOf(copy: ImmichCopy | undefined, picture: Picture<SourceEntry>): boolean {
	const entry = picture.rendered
	return copy !== undefined && entry !== null && isImmichEntry(entry) && copy.inNextcloud(entry.asset)
}

/** The assets of the pictures with their decisions and whether their copy is in Nextcloud, for the move to Nextcloud (IMMICH-008.1, IMMICH-009.18). */
export function gridAssets(pictures: readonly Picture<SourceEntry>[], decisionOf: ReturnType<typeof useImmichCull>['decisionOf'], copy: ImmichCopy | undefined) {
	return pictures.flatMap((picture) => {
		const entry = picture.rendered
		return entry !== null && isImmichEntry(entry) ? [{ assetId: entry.asset.assetId, name: entry.asset.name, decision: decisionOf(picture), inNextcloud: copy?.inNextcloud(entry.asset) ?? false }] : []
	})
}
