// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from '../logic/folder-row.ts'

import { folderName } from '../logic/folder-row.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { dayText, undecidedText } from './folders-text.ts'

/** The tooltip of *Mark done* in the grid: what it does with photos still undecided (FOLDERS-008.15). */
export function markDoneTip(undecided: number): string {
	return undecided > 0
		? n('honeycomb', '{count} photo is still undecided; the folder can be marked done anyway', '{count} photos are still undecided; the folder can be marked done anyway', undecided, { count: formatNumber(undecided) })
		: t('honeycomb', 'Mark this folder done')
}

/** The badge beside a done folder's name: *Done · 2026-12-06*. */
export function doneBadgeText(at: number): string {
	return t('honeycomb', 'Done · {date}', { date: dayText(at) }, undefined, PLAIN_TEXT)
}

/** *All 412 photos decided*. */
export function allDecidedText(total: number): string {
	return n('honeycomb', 'All {count} photo decided', 'All {count} photos decided', total, { count: formatNumber(total) })
}

/** The done band's note on the photos left undecided, or that all are decided. */
export function doneNoteText(undecided: number, total: number): string {
	return undecided > 0
		? n('honeycomb', '{count} photo is still undecided. It stays in the grid and can be decided later.', '{count} photos are still undecided. They stay in the grid and can be decided later.', undecided, { count: formatNumber(undecided) })
		: n('honeycomb', 'All {count} photo decided. New photos will show as "n new" in Folders.', 'All {count} photos decided. New photos will show as "n new" in Folders.', total, { count: formatNumber(total) }, PLAIN_TEXT)
}

/** The next suggested folder: its name and its undecided photos. */
export function nextFolderText(row: FolderRow): string {
	return `${folderName(row)} · ${undecidedText(row.undecided)}`
}
