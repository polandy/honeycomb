// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SeriesStep, TagStep } from '../logic/undo.ts'
import type { RowStep } from './cull-core.ts'

import { memberIds } from '../logic/pairing.ts'

/** Whether none of the step's files is among the `live` file ids any more. */
export function stepGone(step: RowStep | TagStep<Picture<ListingEntry>> | SeriesStep, live: ReadonlySet<number>): boolean {
	const fileIds = step.kind === 'tags' ? step.pictures.flatMap(memberIds) : step.after.map(({ fileId }) => fileId)
	return fileIds.length > 0 && !fileIds.some((fileId) => live.has(fileId))
}
