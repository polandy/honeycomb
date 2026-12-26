// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { PlannedPicture } from '../logic/move-plan.ts'
import type { MoveFailure } from '../logic/move-report.ts'
import type { Picture } from '../logic/pairing.ts'
import type { MoveFlowContext } from './move-flow-context.ts'

import { filesOf } from '../logic/delete-summary.ts'
import { UNLISTED } from '../logic/fresh-check.ts'
import { memberIds } from '../logic/pairing.ts'

/** The pictures a move leaves where they are, each with the reason its report gives. */
export type HeldPictures = ReadonlyMap<Picture<ListingEntry>, MoveFailure>

/** What the listing right before a move found: the sidecars added beside the pictures since, and the pictures it cannot confirm (MOVE-004.42, .43). */
interface FreshFindings {
	readonly added: ReadonlyMap<Picture<ListingEntry>, readonly ListingEntry[]>
	readonly held: HeldPictures
}

const CHANGED: MoveFailure = 'changed'
const NOT_SENT: MoveFailure = 'notSent'

/** Lists the pictures' folders again; a picture of a folder that cannot be listed is not sent, one whose members changed counts as changed. */
export async function freshFindings(pictures: readonly Picture<ListingEntry>[], check: MoveFlowContext['check']): Promise<FreshFindings> {
	const { passed, skipped } = await check(pictures)
	const fresh = new Map(passed.map((picture) => [memberIds(picture).join(), picture]))
	const added = new Map(pictures.flatMap((picture) => {
		const known = new Set(picture.sidecars.map(({ path }) => path))
		const sidecars = fresh.get(memberIds(picture).join())?.sidecars.filter(({ path }) => !known.has(path)) ?? []
		return sidecars.length === 0 ? [] : [[picture, sidecars] as const]
	}))
	return { added, held: new Map(skipped.map(({ picture, reason }) => [picture, reason === UNLISTED ? NOT_SENT : CHANGED])) }
}

/** The planned pictures a second send leaves: those the listing cannot confirm or gives a sidecar the plan has no name for; a half-moved picture is not checked. */
export async function heldAgain(planned: readonly PlannedPicture[], check: MoveFlowContext['check']): Promise<HeldPictures> {
	const whole = planned.flatMap(({ files }) => {
		const picture = files[0]!.file.picture
		return files.length === filesOf(picture).length ? [picture] : []
	})
	const { added, held } = await freshFindings(whole, check)
	return new Map([...held, ...[...added.keys()].map((picture) => [picture, CHANGED] as const)])
}
