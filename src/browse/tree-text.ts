// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { photosText } from '../folders/folders-text.ts'
import { t } from '../shared/l10n.ts'

/** The status region's line once a folder chosen in the tree shows: "B, 80 photos" (BROWSE-001.12). */
export function folderShownText(name: string, photos: number): string {
	return t('honeycomb', '{name}, {photos}', { name, photos: photosText(photos) })
}

/** The toast when the folder an address names is gone (BROWSE-006.10). */
export function folderGoneText(): string {
	return t('honeycomb', 'This folder is no longer there')
}

/** The toast when the Browse position's folder is gone (BROWSE-004.4). */
export function lastFolderGoneText(): string {
	return t('honeycomb', 'The last folder is no longer there')
}
