// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { RawChoice } from '../logic/cull-raws.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { CullRawsContext } from './cull-raws-flow.ts'

import { computed, watch } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useCullRaws } from './cull-raws-flow.ts'

/** What the *Cull finished* card takes from the page: the cull, the folders home, the delete flow and the card's own session. */
export interface FinishedCardContext extends Omit<CullRawsContext, 'refresh'> {
	readonly home: {
		readonly finishing: Ref<FolderRow | null>
		readonly markFinished: (after?: (row: FolderRow) => Promise<void>) => Promise<void>
		readonly refreshQuietly: () => Promise<void>
	}
	readonly capped: () => boolean
	readonly rejected: () => number
	readonly originalsProtected: boolean
	readonly session: { readonly close: () => void, readonly leave: () => void, readonly back: () => void }
	readonly deleting: { readonly review: () => void, readonly removeRawsOf: (pictures: readonly Picture<ListingEntry>[]) => void, readonly dialog: Ref<unknown> }
}

/** The props and events of the *Cull finished* card: its RAW section, *Mark folder done* with the choice, and the reviews (FOLDERS-008.8, .26 to .34). */
export function useFinishedCard(context: FinishedCardContext) {
	const raws = useCullRaws({ ...context, refresh: context.home.refreshQuietly })
	/** Reviews the RAWs of the card in the summary, which returns to the card (FOLDERS-008.33). */
	function reviewRaws() {
		context.session.leave()
		context.deleting.removeRawsOf(context.pictures())
	}
	watch(context.deleting.dialog, (open) => open === null && context.session.back())
	return computed(() => ({
		markable: context.home.finishing.value !== null && !context.capped(),
		rejects: context.originalsProtected ? 0 : context.rejected(),
		raws: raws.raws.value,
		originalsProtected: context.originalsProtected,
		onClose: context.session.close,
		onMarkDone: (choice: RawChoice | null) => fireAndLog(context.home.markFinished((row) => raws.apply(choice, row)), 'Could not finish marking the folder done'),
		onReviewRaws: reviewRaws,
		onReviewRejects: context.deleting.review,
	}))
}
