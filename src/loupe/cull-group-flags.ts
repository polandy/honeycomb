// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, StoredDecision } from '../logic/decision.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { LookalikeFlagsContext } from './use-lookalike-flags.ts'

import { sameState } from '../logic/lookalike-flags.ts'
import { memberIds } from '../logic/pairing.ts'

/** What the group's flags read of the open cull and hand to it. */
export interface GroupFlagsCull {
	readonly pictureOf: (fileId: PictureId) => Picture<SourceEntry> | undefined
	readonly decisionOf: (picture: Picture<SourceEntry>) => Decision
	readonly showSaved: (rows: readonly StoredDecision[]) => void
}

/** The open cull's side of the group's flags: its own state of a picture it holds, and every member of a flagged picture shown without a step (LOUPE-005.18). */
export function cullGroupFlags(cull: GroupFlagsCull): Pick<LookalikeFlagsContext, 'held' | 'show'> {
	return {
		held(fileId) {
			const picture = cull.pictureOf(fileId)
			if (picture === undefined) {
				return null
			}
			const { flag, keepRaw } = cull.decisionOf(picture)
			return { flag, keepRaw }
		},
		show(flags) {
			cull.showSaved(flags.flatMap(({ members, state, instead }) => {
				const picture = members.map((fileId) => cull.pictureOf(fileId)).find((each) => each !== undefined)
				return picture === undefined || (instead !== undefined && !sameState(cull.decisionOf(picture), instead)) ? [] : memberIds(picture).map((fileId) => ({ fileId, ...cull.decisionOf(picture), ...state }))
			}))
		},
	}
}
