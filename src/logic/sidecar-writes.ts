// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Decision, DecisionField } from './decision.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'
import type { CountsOf } from './sidecar-pass.ts'
import type { SidecarFailure } from './sidecar-sync.ts'
import type { Tag, TagChange } from './tag.ts'
import type { XmpCacheRow } from './xmp-cache.ts'

type Written = Promise<{ written: number, failed: SidecarFailure[] }>
type DecisionOf = (picture: Picture<ListingEntry>) => Decision
type Paths = ReadonlyMap<Picture<ListingEntry>, ReadonlySet<string>>

/** How the cull reads decisions and tags from the sidecars and writes them through (XMP-003, TAGS-002). */
export interface SidecarWrites {
	readonly read: (pictures: readonly Picture<ListingEntry>[]) => Promise<{ decided: { picture: Picture<ListingEntry>, decision: Decision }[], tagged: { picture: Picture<ListingEntry>, tags: Tag[] }[], rows: ReadonlyMap<number, XmpCacheRow> }>
	/** Writes the fields of the decisions; `undoes` says what an undone step had written, which another program may have changed since (XMP-003.61). */
	readonly write: (pictures: readonly Picture<ListingEntry>[], decisionOf: DecisionOf, fields: readonly DecisionField[], paths?: Paths, counts?: CountsOf, undoes?: DecisionOf) => Written
	/** Like `write`, but starts at once: the next visit's write of a flag no step is still adding to (XMP-008.21). */
	readonly writeNow?: SidecarWrites['write']
	readonly writeTags: (pictures: readonly Picture<ListingEntry>[], change: TagChange, paths?: Paths, counts?: CountsOf) => Written
	/** Asks before each save whose sidecar ETag the server must not record (XMP-003.62). */
	readonly withholdEtags?: (isWithheld: (fileId: PictureId) => boolean) => void
}
