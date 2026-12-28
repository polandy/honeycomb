// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { PlannedPicture } from '../logic/move-plan.ts'
import type { MovedFile, MoveFailure } from '../logic/move-report.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { MoveFlowContext } from './move-flow-context.ts'

import { UNLISTED } from '../logic/fresh-check.ts'
import { MOVE_STOPS, NOT_LISTED } from '../logic/move-report.ts'
import { memberIds } from '../logic/pairing.ts'

/** The pictures a move leaves where they are, each with the reason its report gives. */
export type HeldPictures = ReadonlyMap<Picture<ListingEntry>, MoveFailure>

/** What the listing right before a move found: the sidecars added beside the pictures since, and the pictures it cannot confirm (MOVE-004.42, .43). */
interface FreshFindings {
	readonly added: ReadonlyMap<Picture<ListingEntry>, readonly ListingEntry[]>
	readonly held: HeldPictures
}

const CHANGED: MoveFailure = 'changed'

/** The move endpoint, and the ids of the files whose last request got no answer: the server may have moved them (MOVE-004.44). */
export function trackAnswers(move: MoveFlowContext['move']) {
	const unanswered = new Set<PictureId>()
	return {
		unanswered,
		move: async (chunk: Parameters<typeof move>[0]) => {
			const ids = chunk.flat().map(({ fileId }) => fileId)
			ids.forEach((id) => unanswered.add(id))
			const answers = await move(chunk)
			ids.forEach((id) => unanswered.delete(id))
			return answers
		},
	}
}

/** Lists the pictures' folders again; a picture of a folder that cannot be listed is not sent, one whose members changed counts as changed, unless a request without an answer may have moved it. */
export async function freshFindings(pictures: readonly Picture<ListingEntry>[], check: MoveFlowContext['check'], unanswered: ReadonlySet<PictureId>): Promise<FreshFindings> {
	const { passed, skipped } = await check(pictures)
	const fresh = new Map(passed.map((picture) => [memberIds(picture).join(), picture]))
	const added = new Map(pictures.flatMap((picture) => {
		const known = new Set(picture.sidecars.map(({ path }) => path))
		const sidecars = fresh.get(memberIds(picture).join())?.sidecars.filter(({ path }) => !known.has(path)) ?? []
		return sidecars.length === 0 ? [] : [[picture, sidecars] as const]
	}))
	const held = skipped.flatMap(({ picture, reason, gone }): [Picture<ListingEntry>, MoveFailure][] => {
		const mayHaveMoved = memberIds(picture).some((id) => unanswered.has(id))
		if (reason === UNLISTED) {
			return [[picture, mayHaveMoved ? MOVE_STOPS.noAnswer : NOT_LISTED]]
		}
		return mayHaveMoved && gone === true ? [] : [[picture, CHANGED]]
	})
	return { added, held: new Map(held) }
}

/** The planned pictures a second send leaves: those the listing cannot confirm or gives a sidecar the plan has no name for; a picture of which a file left its path is not checked. */
export async function heldAgain(planned: readonly PlannedPicture[], moved: readonly MovedFile[], check: MoveFlowContext['check'], unanswered: ReadonlySet<PictureId>): Promise<HeldPictures> {
	const halfMoved = new Set(moved.filter(({ from, path }) => path !== from).map(({ file }) => file.picture))
	const unmoved = planned.map(({ files }) => files[0]!.file.picture).filter((picture) => !halfMoved.has(picture))
	const { added, held } = await freshFindings(unmoved, check, unanswered)
	return new Map([...held, ...[...added.keys()].map((picture) => [picture, CHANGED] as const)])
}
