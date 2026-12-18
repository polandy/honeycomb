// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderKind } from './trip-tag.ts'

import { t } from '../shared/l10n.ts'
import { FOLDER_KIND, TAG_PARENTS } from './trip-tag.ts'

/** The placeholder of the trip in a tag the confirm names. */
const TRIP = '<trip>'

/** "Selection" or "Slideshow" (SELFOLDERS-001.2, 003.13). */
export function kindText(kind: FolderKind): string {
	return kind === FOLDER_KIND.SLIDESHOW ? t('honeycomb', 'Slideshow') : t('honeycomb', 'Selection')
}

/** The name of the kind switch of the folder detail. */
export const kindGroupText = () => t('honeycomb', 'Kind')

/** "Adds Selektion/<trip> and Diashow/<trip> to the XMP of", naming the tag of each kind tagged (SELFOLDERS-004.4, 004.12). */
export function tagIntoText(kinds: readonly FolderKind[]): string {
	const [first, second] = (kinds.length === 0 ? [FOLDER_KIND.SELECTION] : kinds).map((kind) => `${TAG_PARENTS[kind]}/${TRIP}`)
	return second === undefined
		? t('honeycomb', 'Adds {tag} to the XMP of', { tag: first! })
		: t('honeycomb', 'Adds {first} and {second} to the XMP of', { first: first!, second })
}
