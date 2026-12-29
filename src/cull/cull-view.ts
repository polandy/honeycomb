// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../logic/decision.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { SortOrder } from '../logic/picture-order.ts'
import type { Tag } from '../logic/tag.ts'

import { computed } from 'vue'
import { UNDECIDED } from '../logic/decision.ts'
import { filterPictures, filtersByDecision, isDefaultFlags } from '../logic/picture-filter.ts'
import { sortPictures } from '../logic/picture-order.ts'

/** What the filters read of the pictures: their decisions, tags, steps and edits. */
export interface FilteredPictures<P extends Picture<ListingEntry>> {
	readonly decisionOf: (picture: P) => Decision
	readonly tagsOf: (picture: P) => readonly Tag[]
	/** Whether a step of the user wrote the picture's decision. */
	readonly isStepped: (picture: P) => boolean
	/** Whether the picture has an edit; missing where none can have one. */
	readonly isEdited?: ((picture: Picture<SourceEntry>) => boolean) | undefined
}

/** What the grid's view is made of: the pictures, how they are filtered and sorted, and what the filters read of them. */
export interface CullViewSource<P extends Picture<ListingEntry>> extends FilteredPictures<P> {
	readonly pictures: () => readonly P[]
	readonly filters: () => Filters
	readonly sortOrder: () => SortOrder
	readonly grouped: () => boolean
	readonly compareNames: (a: string, b: string) => number
}

/** The ordered pictures that pass the filters; a photo the user rejected here stays under the default flag filter until the folder set changes (GRID-002.14). */
export function narrowPictures<P extends Picture<ListingEntry>>(ordered: readonly P[], filters: Filters, source: FilteredPictures<P>): P[] {
	const keepsRejected = isDefaultFlags(filters.flags)
	const kept = (picture: P, decision: Decision) => keepsRejected && decision.flag === 'rejected' && source.isStepped(picture)
	// Filters that ignore decisions read none, so a decision leaves this view alone.
	return filterPictures(ordered, filtersByDecision(filters) ? source.decisionOf : () => UNDECIDED, source.tagsOf, filters, kept, source.isEdited)
}

/** The pictures the grid shows: sorted once per listing and sort order, filtered again in one pass only when the filters look at decisions. */
export function useCullView<P extends Picture<ListingEntry>>(source: CullViewSource<P>) {
	const ordered = computed(() => sortPictures(source.pictures(), source.sortOrder(), source.compareNames, source.grouped()))
	return computed(() => narrowPictures(ordered.value, source.filters(), source))
}
