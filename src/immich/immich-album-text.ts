// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AlbumRow, AlbumsFailure } from '../logic/immich-albums.ts'

import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { stateText } from './immich-text.ts'

/** The sub-line of an album in the source list: its photos, the undecided ones and its newest day (IMMICH-005.8, .10, .11). */
export function albumLine(row: AlbumRow, formatDate: (seconds: number) => string): string {
	switch (row.kind) {
		case 'counting':
			return t('honeycomb', 'Counting…')
		case 'failed':
			return t('honeycomb', 'Could not count')
		case 'empty':
			return t('honeycomb', 'Empty')
		case 'counted': {
			const photos = n('honeycomb', '{count} photo', '{count} photos', row.count, { count: formatNumber(row.count) })
			const undecided = row.complete ? [] : [n('honeycomb', '{count} undecided', '{count} undecided', row.undecided, { count: formatNumber(row.undecided) })]
			const added = row.added === 0 ? [] : [n('honeycomb', '{count} new', '{count} new', row.added, { count: formatNumber(row.added) })]
			return [photos, ...undecided, ...added, formatDate(row.newestAt)].join(' · ')
		}
	}
}

/** The pill of an album: *Marked done* once marked, else *Complete* when nothing is undecided (IMMICH-005.11, .50). */
export function albumStatusText(row: AlbumRow): string | null {
	if (!('done' in row)) {
		return null
	}
	if (row.done !== null) {
		return t('honeycomb', 'Marked done')
	}
	return row.complete ? t('honeycomb', 'Complete') : null
}

/** How many of the connection's albums are marked done (IMMICH-005.19). */
export function albumsDoneText(done: number, albums: number): string {
	return t('honeycomb', 'Immich albums done: {done} of {albums}', { done: formatNumber(done), albums: formatNumber(albums) })
}

/** Why the albums of a connection cannot be listed, never Immich's own text (IMMICH-005.32, .38). */
export function albumsFailedText(failure: AlbumsFailure): string {
	if (failure === 'scope') {
		return t('honeycomb', 'Albums can’t be listed: the API key lacks the album.read scope. Ask your admin to add it.')
	}
	return failure === null
		? t('honeycomb', 'Albums can’t be listed.')
		: t('honeycomb', 'Albums can’t be listed: {state}.', { state: stateText(failure) }, undefined, PLAIN_TEXT)
}
