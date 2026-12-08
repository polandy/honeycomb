// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNode } from './folder-hierarchy.ts'

import { scopeSums } from './folder-hierarchy.ts'

/** The fewest characters, after trimming, a search starts for (SEARCH-001.6). */
export const SEARCH_MIN_CHARS = 2
/** The folder rows shown before *Show all* (SEARCH-003.1). */
export const FOLDER_ROWS = 5
/** The pause after the last keystroke before a search starts (SEARCH-001.11). */
export const SEARCH_DEBOUNCE_MS = 250
/** The photo results a run stops at (SEARCH-002.9). */
export const SEARCH_PHOTO_CAP = 2000

/** A folder whose own name holds every word of the query. */
export interface FolderMatch {
	readonly name: string
	readonly path: string
	/** The parent folder's path, null for a library root. */
	readonly parent: string | null
	/** The photos of the folder's whole subtree. */
	readonly photos: number
}

/** A run of a name, marked where it matches the query. */
export interface NamePart {
	readonly text: string
	readonly marked: boolean
}

const WHITE_SPACE = /\s+/

/** The lower-case words of a query: its trimmed text split at white space (SEARCH-001.5). */
export function searchWords(text: string): string[] {
	const trimmed = text.trim().toLowerCase()
	return trimmed === '' ? [] : trimmed.split(WHITE_SPACE)
}

/** Whether `name` holds every word, in any case; no word matches nothing (SEARCH-001.5). */
export function matchesWords(name: string, words: readonly string[]): boolean {
	const lower = name.toLowerCase()
	return words.length > 0 && words.every((word) => lower.includes(word))
}

/** The folders below `scope`, or in every root without one, whose own name matches, in tree order (SEARCH-001.7). */
export function folderMatches(tree: readonly FolderNode[], scope: FolderNode | null, words: readonly string[]): FolderMatch[] {
	const matches: FolderMatch[] = []
	const visit = (node: FolderNode, parent: string | null): void => {
		if (matchesWords(node.name, words)) {
			matches.push({ name: node.name, path: node.path, parent, photos: scopeSums(node, true).photos })
		}
		node.children.forEach((child) => visit(child, node.path))
	}
	if (scope === null) {
		tree.forEach((root) => visit(root, null))
	} else {
		scope.children.forEach((child) => visit(child, scope.path))
	}
	return matches
}

/** `name` split around the earliest match of any word, keeping the name's own case (SEARCH-003.1). */
export function markedName(name: string, words: readonly string[]): NamePart[] {
	const lower = name.toLowerCase()
	let start = -1
	let length = 0
	for (const word of words) {
		const at = lower.indexOf(word)
		if (at >= 0 && (start < 0 || at < start)) {
			start = at
			length = word.length
		}
	}
	if (start < 0) {
		return [{ text: name, marked: false }]
	}
	return [
		{ text: name.slice(0, start), marked: false },
		{ text: name.slice(start, start + length), marked: true },
		{ text: name.slice(start + length), marked: false },
	].filter((part) => part.text !== '')
}
