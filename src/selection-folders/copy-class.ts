// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The copy classes in the order of the bars and the legend (SELFOLDERS-002). */
export const COPY_CLASSES = ['identical', 're-encoded', 'edited', 'dng-only', 'no-original'] as const

/** The classes whose copies step 2 leaves in their folder. */
export const LEFT_CLASS = { EDITED: 'edited', DNG_ONLY: 'dng-only', NO_ORIGINAL: 'no-original' } as const

/** What the scan found for one photo of a selection folder. */
export type CopyClass = typeof COPY_CLASSES[number]

/** The rule that found the original (ADR 0105). */
export type MatchRule = 'document-id' | 'content-hash' | 'exif'

/** Why a copy is *Edited* or *No original*. */
export type CopyReason = 'pixels-differ' | 'not-comparable' | 'raw-differs' | 'no-match' | 'ambiguous' | 'unreadable' | 'not-a-copy'

/** How the server compared the decoded pixels of a pair; null when it took no pixel hash (ADR 0106). */
export type PixelFact = 'equal' | 'differ' | 'not-comparable' | null

/** One photo file of a copy or an original picture. */
export interface MemberFacts {
	readonly fileId: number
	readonly path: string
	/** SHA-256 of its bytes; null when the scan has none. */
	readonly contentHash: string | null
	readonly raw: boolean
	/** The file's etag, which versions its thumbnail. */
	readonly etag?: string
}

/** One picture: its photo files (LISTING-002). */
export interface PictureFacts {
	readonly members: readonly MemberFacts[]
	/** Its sidecars, whose cached edit its thumbnail shows (EDIT-007.2). */
	readonly sidecars?: readonly { readonly fileId: number }[]
}

/** The facts the server stores for one copy (SELFOLDERS-002, `GET …/scans/latest`). */
export interface CopyFacts {
	readonly fileId: number
	readonly folderId: number
	readonly members: readonly MemberFacts[]
	/** The copy's sidecars, which step 2 trashes with it (SELFOLDERS-005). */
	readonly sidecars?: readonly { readonly fileId: number, readonly etag: string, readonly path?: string }[]
	readonly unreadable: boolean
	/** The first rule that found a picture; null when none did. */
	readonly rule: MatchRule | null
	/** The pictures that rule found. */
	readonly originals: readonly PictureFacts[]
	readonly pixels: PixelFact
	readonly excluded: boolean
	readonly notACopy: boolean
}

/** The class of one copy and what the preview shows of it. */
export interface CopyVerdict {
	readonly facts: CopyFacts
	readonly copyClass: CopyClass
	readonly reason: CopyReason | null
	readonly rule: MatchRule | null
	/** The original's rendered member, or its RAW for *DNG only*; null when there is no single original. */
	readonly original: MemberFacts | null
	/** The pictures of equal content the original stands for ("2 originals"). */
	readonly originalCount: number
	/** The copies of the folder that share this original ("2 copies"). */
	readonly copyCount: number
}

/** The count per class, in the bar order. */
export type ClassCounts = Record<CopyClass, number>

/** The classes whose copies step 2 moves to the trash bin. */
const TRASHED: ReadonlySet<CopyClass> = new Set(['identical', 're-encoded'])

/**
 *
 */
function rendered(members: readonly MemberFacts[]): MemberFacts | undefined {
	return members.find((member) => !member.raw)
}

/**
 *
 */
function sameBytes(a: MemberFacts, b: MemberFacts): boolean {
	return a.contentHash !== null && a.contentHash === b.contentHash
}

/**
 *
 */
function firstByPath(first: PictureFacts, rest: readonly PictureFacts[]): PictureFacts {
	const path = (picture: PictureFacts): string => picture.members[0]?.path ?? ''
	return rest.reduce((best, picture) => (path(picture) < path(best) ? picture : best), first)
}

type Classified = Pick<CopyVerdict, 'copyClass' | 'reason'>

/**
 *
 */
function compare(facts: CopyFacts, original: PictureFacts): Classified {
	const copyRendered = rendered(facts.members)
	const originalRendered = rendered(original.members)
	if (originalRendered === undefined) {
		return { copyClass: 'dng-only', reason: null }
	}
	if (facts.members.some((member) => member.raw)) {
		const all = facts.members.every((member) => original.members.some((other) => sameBytes(member, other)))
		return all ? { copyClass: 'identical', reason: null } : { copyClass: 'edited', reason: 'raw-differs' }
	}
	if (copyRendered !== undefined && sameBytes(copyRendered, originalRendered)) {
		return { copyClass: 'identical', reason: null }
	}
	if (facts.pixels === 'equal') {
		return { copyClass: 're-encoded', reason: null }
	}
	return { copyClass: 'edited', reason: facts.pixels === 'differ' ? 'pixels-differ' : 'not-comparable' }
}

/** The class of one copy from its facts (SELFOLDERS-002, ADR 0105, 0106); `copyCount` is 1 until `folderVerdicts` counts. */
export function classify(facts: CopyFacts): CopyVerdict {
	const base = { facts, rule: facts.rule, copyCount: 1 }
	if (facts.unreadable) {
		return { ...base, copyClass: 'no-original', reason: 'unreadable', original: null, originalCount: 0 }
	}
	const [first, ...rest] = facts.originals
	if (facts.rule === null || first === undefined) {
		return { ...base, copyClass: 'no-original', reason: 'no-match', original: null, originalCount: 0 }
	}
	if (facts.rule !== 'content-hash' && facts.originals.length > 1) {
		return { ...base, copyClass: 'no-original', reason: 'ambiguous', original: null, originalCount: 0 }
	}
	const picture = firstByPath(first, rest)
	const original = rendered(picture.members) ?? picture.members[0] ?? null
	const originalCount = facts.originals.length
	if (facts.notACopy) {
		return { ...base, copyClass: 'no-original', reason: 'not-a-copy', original, originalCount }
	}
	return { ...base, ...compare(facts, picture), original, originalCount }
}

/** The originals of a folder's verdicts with how many copies share each. */
export function copiesPerOriginal(verdicts: readonly CopyVerdict[]): Map<number, number> {
	const counts = new Map<number, number>()
	for (const verdict of verdicts) {
		if (verdict.original !== null) {
			counts.set(verdict.original.fileId, (counts.get(verdict.original.fileId) ?? 0) + 1)
		}
	}
	return counts
}

/** The verdicts of one folder's copies, each with the count of copies sharing its original (SELFOLDERS-002.11). */
export function folderVerdicts(copies: readonly CopyFacts[]): CopyVerdict[] {
	const verdicts = copies.map(classify)
	const counts = copiesPerOriginal(verdicts)
	return verdicts.map((verdict) => (verdict.original === null ? verdict : { ...verdict, copyCount: counts.get(verdict.original.fileId) ?? 1 }))
}

/** The count per class of the verdicts (SELFOLDERS-003.1). */
export function classTotals(verdicts: readonly CopyVerdict[]): ClassCounts {
	const counts: ClassCounts = { identical: 0, 're-encoded': 0, edited: 0, 'dng-only': 0, 'no-original': 0 }
	for (const verdict of verdicts) {
		counts[verdict.copyClass] += 1
	}
	return counts
}

/** The photos step 1 tags and the copies step 2 trashes; excluded pairs take no part (SELFOLDERS-003.7, 003.8). */
export function stepCounts(verdicts: readonly CopyVerdict[]): { readonly tag: number, readonly trash: number } {
	const included = verdicts.filter((verdict) => !verdict.facts.excluded)
	return { tag: included.length, trash: included.filter((verdict) => TRASHED.has(verdict.copyClass)).length }
}
