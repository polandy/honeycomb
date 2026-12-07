// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from '../logic/folder-set.ts'

import { errorCodeOf } from '../api/core.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** A folder set's name under *Recent*: "Trip", "Trip + subfolders", "3 folders"; the root is *Home*. */
export function folderSetName({ paths, subfolders }: FolderSet): string {
	if (paths.length === 1) {
		const name = paths[0]!.split('/').pop() || t('honeycomb', 'Home')
		return subfolders ? t('honeycomb', '{name} + subfolders', { name }, undefined, PLAIN_TEXT) : name
	}
	const count = { count: formatNumber(paths.length) }
	return subfolders
		? n('honeycomb', '{count} folder + subfolders', '{count} folders + subfolders', paths.length, count)
		: n('honeycomb', '{count} folder', '{count} folders', paths.length, count)
}

/** The error code of a listing that holds more than one request can (LISTING-001.21). */
const TOO_LARGE = 'too-large'

/** Why a folder set did not open, naming a timeout (DECISIONS-002.19) or a listing that is too large (APP-001.28). */
export function notOpenedText(folderSet: FolderSet, error: unknown): string {
	const name = folderSetName(folderSet)
	if (errorCodeOf(error) === TOO_LARGE) {
		return t('honeycomb', 'Could not open {name}: it is too large, pick fewer folders.', { name }, undefined, PLAIN_TEXT)
	}
	return error instanceof RequestTimeoutError
		? t('honeycomb', 'Could not open {name}: the server did not answer within {seconds} s.', { name, seconds: error.seconds }, undefined, PLAIN_TEXT)
		: t('honeycomb', 'Could not open {name}.', { name }, undefined, PLAIN_TEXT)
}

/** The step of a folder set opening: "Listing photos: 1 of 3 folders…" (LISTING-003.30). */
export function listingStepText(done: number, total: number): string {
	return n('honeycomb', 'Listing photos: {done} of {total} folder…', 'Listing photos: {done} of {total} folders…', total, { done: formatNumber(done), total: formatNumber(total) })
}
