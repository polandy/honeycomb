// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { CopyVerdict, MemberFacts } from './copy-class.ts'

import { shallowRef } from 'vue'
import { pairPictures, pictureMembers } from '../logic/pairing.ts'
import { openFailedText, openMissingText, openUnlistedText } from './selection-folders-viewer-text.ts'

/** How a pair is looked at: beside its original, or the copy alone. */
export const VIEWED = { COMPARE: 'compare', LOUPE: 'loupe' } as const

/** What is open over the preview. */
export type Viewed =
	| { readonly kind: typeof VIEWED.COMPARE, readonly pictures: readonly [Picture<ListingEntry>, Picture<ListingEntry>] }
	| { readonly kind: typeof VIEWED.LOUPE, readonly picture: Picture<ListingEntry> }

/** What the viewer takes from the module. */
export interface PairViewerDeps {
	/** The entries of the files the user can read, the others left out (SELFOLDERS-003.14). */
	readonly photos: (fileIds: readonly number[]) => Promise<ListingEntry[]>
	readonly pairing: () => PairingSettings
	readonly showError: (text: string) => void
	readonly log: (error: unknown) => void
}

/** One side of a pair: the photo its card shows, and the files asked for it. */
interface Side {
	readonly shown: MemberFacts
	readonly fileIds: readonly number[]
}

const idsOf = (files: readonly { readonly fileId: number }[] = []) => files.map(({ fileId }) => fileId)

/** The copy, then its original unless it has none or is marked not a copy. */
function sidesOf({ facts, original }: CopyVerdict): Side[] {
	const copy = { shown: facts.members.find((member) => !member.raw) ?? facts.members[0]!, fileIds: [...idsOf(facts.members), ...idsOf(facts.sidecars)] }
	if (original === null || facts.notACopy) {
		return [copy]
	}
	const picture = facts.originals.find(({ members }) => members.some(({ fileId }) => fileId === original.fileId))
	return [copy, { shown: original, fileIds: [...idsOf(picture?.members ?? [original]), ...idsOf(picture?.sidecars)] }]
}

/** The side's picture among the answered entries; null when its shown file is not among them. */
function pictureOf(side: Side, entries: readonly ListingEntry[], pairing: PairingSettings): Picture<ListingEntry> | null {
	const own = entries.filter((entry) => side.fileIds.some((fileId) => fileId === entry.fileId))
	return pairPictures(own, pairing).find((picture) => pictureMembers(picture).some(({ fileId }) => fileId === side.shown.fileId)) ?? null
}

const nameOf = ({ path }: MemberFacts) => path.slice(path.lastIndexOf('/') + 1)

/** The pair open over the preview, which it leaves as it was (SELFOLDERS-003.6). */
export function usePairViewer(deps: PairViewerDeps) {
	const shown = shallowRef<Viewed | null>(null)
	/** The copy whose pair is being read, by file id. */
	const opening = shallowRef<number | null>(null)
	/** The pressed element, which takes the focus back on leaving. */
	let opener: HTMLElement | null = null
	/** The latest open or drop; an older answer is dropped. */
	let turn = 0

	/** Drops an answer still to come, as when the page under it moved on (SELFOLDERS-003.16). */
	function drop(): void {
		turn++
		opening.value = null
	}

	/** Reads the pair's files, then shows them; a file that is gone or not readable opens nothing. */
	async function open(verdict: CopyVerdict, from: HTMLElement | null = null): Promise<void> {
		if (opening.value === verdict.facts.fileId) {
			return
		}
		const asked = ++turn
		opening.value = verdict.facts.fileId
		opener = from
		const sides = sidesOf(verdict)
		let entries: ListingEntry[]
		try {
			entries = await deps.photos(sides.flatMap((side) => side.fileIds))
		} catch (error) {
			deps.log(error)
			if (asked === turn) {
				opening.value = null
				deps.showError(openFailedText())
			}
			return
		}
		if (asked !== turn) {
			return
		}
		opening.value = null
		const pictures = sides.map((side) => pictureOf(side, entries, deps.pairing()))
		const missing = pictures.indexOf(null)
		if (missing >= 0) {
			const { shown: member } = sides[missing]!
			const answered = entries.some((entry) => entry.fileId === member.fileId)
			deps.showError(answered ? openUnlistedText(nameOf(member)) : openMissingText(nameOf(member)))
			return
		}
		const [first, second] = pictures
		shown.value = second === undefined ? { kind: VIEWED.LOUPE, picture: first! } : { kind: VIEWED.COMPARE, pictures: [first!, second!] }
	}

	/** Leaves the compare or the loupe, and drops an answer still to come. */
	function close(): void {
		drop()
		shown.value = null
	}

	/** Exchanges A and B of the compare. */
	function swap(): void {
		if (shown.value?.kind === VIEWED.COMPARE) {
			const [first, second] = shown.value.pictures
			shown.value = { kind: VIEWED.COMPARE, pictures: [second, first] }
		}
	}

	return { shown, opening, opener: () => opener, open, drop, close, swap }
}

export type PairViewing = ReturnType<typeof usePairViewer>
