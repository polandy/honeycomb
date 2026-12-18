// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderKind, FolderPair } from '../logic/folder-pairs.ts'

import { PAIR_STATE } from '../logic/folder-pairs.ts'
import { formatFileSize, n, t } from '../shared/l10n.ts'
import { copiesText } from './duplicates-text.ts'
import { folderName } from './pair-rule-text.ts'

/** The arrow between the two folders of a pair; a screen reader gets the names, not the arrow. */
export const PAIR_ARROW = '⇄'

/** The word of each folder kind; a kind is never told by colour alone. */
const KIND_WORDS: Readonly<Record<FolderKind, () => string>> = {
	trip: () => t('honeycomb', 'Trip'),
	other: () => t('honeycomb', 'Other'),
	import: () => t('honeycomb', 'Import'),
	export: () => t('honeycomb', 'Export'),
	backup: () => t('honeycomb', 'Backup'),
	selection: () => t('honeycomb', 'Selection folder'),
	slideshow: () => t('honeycomb', 'Slideshow folder'),
}

/** The word of a folder kind. */
export function kindText(kind: FolderKind): string {
	return KIND_WORDS[kind]()
}

/** The state of a pair, as the chip reads it. */
export function pairStateText(pair: FolderPair): string {
	if (pair.state === PAIR_STATE.SELECTION) {
		return t('honeycomb', 'Handled in Selection folders')
	}
	return pair.keep === null ? t('honeycomb', 'No rule yet') : t('honeycomb', 'Rule: keep {folder}', { folder: folderName(pair[pair.keep].path) })
}

/** "Needs a decision (3)", empty when no group of the pair needs one. */
export function pairDecideText(pair: FolderPair): string {
	return pair.decide === 0 ? '' : t('honeycomb', 'Needs a decision ({count})', { count: pair.decide })
}

/** "98 % of this folder are copies". */
export function coverageText(percent: number): string {
	return t('honeycomb', '{percent} % of this folder are copies', { percent })
}

/** "also in 2 more folders". */
export function moreFoldersText(count: number): string {
	return n('honeycomb', 'also in {count} more folder', 'also in {count} more folders', count, { count })
}

/** The sentence with its first letter in lower case, to continue a list. */
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

/** What a screen reader says of a row: both full paths, the copies, the size and the state. */
export function pairName(pair: FolderPair): string {
	const parts = [`${pair.a.path} ${t('honeycomb', 'and')} ${pair.b.path}`, copiesText(pair.copies), formatFileSize(pair.bytes), lowerFirst(pairStateText(pair))]
	const decide = pairDecideText(pair)
	if (decide !== '') {
		parts.push(lowerFirst(decide))
	}
	return parts.join(', ')
}

/** The lock note of a pair handled in *Selection folders* (DUPLICATES-006 *Hand-off*). */
export function lockNoteText(path: string): string {
	return t('honeycomb', 'Copies in {folder} belong to Selection folders. It tags the trip first and only then moves the verified copy to the trash bin. This page never moves them.', { folder: path })
}

/** The lock note while the *Selection folders* module is removed (ADR 0104). */
export function lockWithoutModuleText(): string {
	return t('honeycomb', 'Selection folder: keep or remove it in Files.')
}

/** What happens to the pair once the folder is handled. */
export function lockAfterText(): string {
	return t('honeycomb', 'The pair disappears after the next scan, once Selection folders has handled the folder.')
}
