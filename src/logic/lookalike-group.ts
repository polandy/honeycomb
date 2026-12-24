// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy, DuplicateGroup } from './duplicates.ts'
import type { FolderKind } from './folder-pairs.ts'

import { isDuplicateGroup } from './duplicates.ts'
import { FOLDER_KINDS } from './folder-pairs.ts'

/** The parts of the similar photos' scope: the photo's own folder, its siblings and its parent (DUPLICATES-009). */
export const SCOPE_PARTS = ['own', 'siblings', 'parent'] as const

/** One part of the scope. */
export type ScopePart = typeof SCOPE_PARTS[number]

/** Which scope parts the group shows (LOUPE-005.10). */
export type ScopeChoice = Readonly<Record<ScopePart, boolean>>

/** The most bits a similar photo's visual hash differs by, of the hash's bits (DUPLICATES-009, the series threshold). */
export const SIMILAR_BITS = { MOST: 10, OF: 64 } as const

/** Every part on, the default. */
export const ALL_SCOPE: ScopeChoice = { own: true, siblings: true, parent: true }

/** How many similar cards the group shows at first and adds on each *Show more* (LOUPE-005.11). */
export const GROUP_PAGE = 24

/** A copy of the look-up's group, with its folder's kind and id; null when the server names none. */
export type LookalikeCopy = DuplicateCopy & { readonly kind: FolderKind, readonly folderId: number | null }

/** The look-up's copy group: a duplicate group whose copies carry their folder's kind. */
export type LookalikeCopies = Omit<DuplicateGroup, 'copies'> & { readonly copies: readonly LookalikeCopy[] }

/** One similar photo of the look-up (DUPLICATES-009). */
export interface SimilarPhoto {
	readonly fileId: number
	readonly name: string
	readonly folder: string
	readonly bits: number
	/** Seconds from the shown photo's capture time; null when either has none. */
	readonly offset: number | null
	readonly series: boolean
	readonly kind: FolderKind
	readonly locked: boolean
	readonly done: boolean
	readonly part: ScopePart
	readonly etag: string
	/** The file ids of its JPEG and RAW, whose flags the group saves (LOUPE-005). */
	readonly members: readonly number[]
	/** The file ids of its sidecars, whose cached edit its card shows (EDIT-007.2). */
	readonly sidecarIds?: readonly number[]
}

/** The folders and photos of one scope part. */
export interface ScopeCount { readonly folders: number, readonly photos: number }

/** What the group view shows of the look-up's answer. */
export interface LookalikeGroup {
	/** The file id of the shown picture's lead, its own row among the copies. */
	readonly lead: number
	readonly copies: LookalikeCopies | null
	readonly similar: readonly SimilarPhoto[]
	readonly notCompared: number
	/** The folders whose photos are not compared yet, the ones *Compare them* queues (LOUPE-005.26). */
	readonly unhashedFolders: readonly string[]
	readonly unreadable: number
	readonly scope: Readonly<Partial<Record<ScopePart, ScopeCount>>>
}

/** How close a similar photo is, in three words (LOUPE-005.9). */
const CLOSENESS = { ALMOST: 'almost', VERY: 'very', CLOSE: 'close' } as const

/** One of the closeness words. */
export type Closeness = typeof CLOSENESS[keyof typeof CLOSENESS]

/** The most bits of each closeness word. */
const ALMOST_BITS = 4
const VERY_BITS = 7

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number'
const isKind = (value: unknown): value is FolderKind => FOLDER_KINDS.some((kind) => kind === value)
const isPart = (value: unknown): value is ScopePart => SCOPE_PARTS.some((part) => part === value)

/** Whether a value is one similar photo with every field the group shows. */
function isSimilar(value: unknown): value is SimilarPhoto {
	return isRecord(value) && isCount(value.fileId) && typeof value.name === 'string' && typeof value.folder === 'string' && isCount(value.bits)
		&& (value.offset === null || isCount(value.offset)) && typeof value.series === 'boolean' && isKind(value.kind)
		&& typeof value.locked === 'boolean' && typeof value.done === 'boolean' && isPart(value.part) && typeof value.etag === 'string'
		&& Array.isArray(value.members) && value.members.every(isCount)
		&& (value.sidecarIds === undefined || (Array.isArray(value.sidecarIds) && value.sidecarIds.every(isCount)))
}

/** The copy group as the answer lists it, the folder id not checked yet. */
type ListedCopies = Omit<LookalikeCopies, 'copies'> & { readonly copies: readonly (DuplicateCopy & { readonly kind: FolderKind, readonly folderId?: unknown })[] }

/** Whether a value is the copy group of the look-up, each copy with its kind and a folder id that is a number or absent. */
function isCopies(value: unknown): value is ListedCopies {
	return value === null || (isDuplicateGroup(value) && value.copies.every((copy) => 'kind' in copy && isKind(copy.kind)
		&& (!('folderId' in copy) || copy.folderId === null || isCount(copy.folderId))))
}

/** The copy group with each copy's folder id, null where the answer names none. */
function withFolderIds(copies: ListedCopies): LookalikeCopies {
	return { ...copies, copies: copies.copies.map((copy) => ({ ...copy, folderId: isCount(copy.folderId) ? copy.folderId : null })) }
}

/** Whether a value is the scope's counts by part. */
function isScope(value: unknown): value is LookalikeGroup['scope'] {
	return isRecord(value) && !Array.isArray(value) && Object.entries(value).every(([part, count]) => isPart(part) && isRecord(count) && isCount(count.folders) && isCount(count.photos))
}

/** The folder paths of an answer; none for an older server's answer without them. */
function foldersOf(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((path): path is string => typeof path === 'string') : []
}

/** The group of the look-up's answer; null for an answer without the group's fields, e.g. from an older server (LOUPE-005.7). */
export function readLookalikeGroup(answer: unknown): LookalikeGroup | null {
	if (!isRecord(answer) || !isCount(answer.lead) || !isCount(answer.notCompared) || !isCount(answer.unreadable) || !isCopies(answer.copies)
		|| !Array.isArray(answer.similar) || !answer.similar.every(isSimilar) || !isScope(answer.scope)) {
		return null
	}
	return { lead: answer.lead, copies: answer.copies === null ? null : withFolderIds(answer.copies), similar: answer.similar, notCompared: answer.notCompared, unhashedFolders: foldersOf(answer.unhashedFolders), unreadable: answer.unreadable, scope: answer.scope }
}

/** The closeness word of a distance in bits: at most 4 almost the same, at most 7 very close, else close. */
export function closenessOf(bits: number): Closeness {
	if (bits <= ALMOST_BITS) {
		return CLOSENESS.ALMOST
	}
	return bits <= VERY_BITS ? CLOSENESS.VERY : CLOSENESS.CLOSE
}

/** The similar photos of the parts switched on, in the answer's order. */
export function inScope(similar: readonly SimilarPhoto[], choice: ScopeChoice): SimilarPhoto[] {
	return similar.filter((photo) => choice[photo.part])
}

/** How many more cards *Show more* adds: a page, or the rest. */
export function moreCount(total: number, shown: number): number {
	return Math.max(0, Math.min(GROUP_PAGE, total - shown))
}

/** The copies besides the shown photo, as the chip counts them. */
export function otherCopies(copies: LookalikeCopies | null): number {
	return copies === null ? 0 : copies.copies.length - 1
}

/** The stored scope choice: the parts switched on, as a comma list; every part when nothing is stored. */
export function parseScopeChoice(stored: string | null): ScopeChoice {
	if (stored === null) {
		return ALL_SCOPE
	}
	const on = new Set(stored.split(','))
	return { own: on.has('own'), siblings: on.has('siblings'), parent: on.has('parent') }
}

/** The scope choice as stored: the parts switched on, as a comma list. */
export function scopeChoiceValue(choice: ScopeChoice): string {
	return SCOPE_PARTS.filter((part) => choice[part]).join(',')
}
