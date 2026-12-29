// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { PLAIN_TEXT, t } from '../shared/l10n.ts'

/** What the button over a pair's thumbnails does, both photos named (SELFOLDERS-003.6). */
export const compareText = (copy: string, original: string) => t('honeycomb', 'Compare {copy} with {original}', { copy, original }, undefined, PLAIN_TEXT)

/** What the button over a copy without original does. */
export const openCopyText = (name: string) => t('honeycomb', 'Open {name}', { name }, undefined, PLAIN_TEXT)

/** A file of the pair the server does not answer (SELFOLDERS-003.14). */
export const openMissingText = (name: string) => t('honeycomb', '{name} is gone, or you cannot read it. Scan again to update the list.', { name }, undefined, PLAIN_TEXT)

/** A file of the pair whose type the settings no longer list. */
export const openUnlistedText = (name: string) => t('honeycomb', '{name} is not a photo type in your settings. Check the file extensions in Settings.', { name }, undefined, PLAIN_TEXT)

/** The request for the pair's files failed. */
export const openFailedText = () => t('honeycomb', 'The photos could not be opened. Try again.')
