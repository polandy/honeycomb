// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeAnswer } from '../logic/lookalikes.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { isLookalikeAnswer } from '../logic/lookalikes.ts'
import { pageSession } from '../shared/page-session.ts'
import { API, ApiResponseError, errorCodeOf } from './core.ts'

/** The scope of the loupe's look-up: the photo's own folder, its sibling folders and its parent (DUPLICATES-009). */
const SCOPE = 'own,siblings,parent'

/** How long one look-up may take, so a lost connection never blocks the next one for good. */
const TIMEOUT_MS = 120_000
/** This page's id, by which its newer look-up ends its older one on the server (DUPLICATES-009). */
const PAGE = pageSession()
/** The code of a look-up the server turned away for now. */
const BUSY_CODE = 'busy'

/** Whether the server turned the look-up away because another one of the user runs or a newer one took its place. */
export const isLookupBusy = (error: unknown) => errorCodeOf(error) === BUSY_CODE

/** The copies and similar photos of the photo `fileId`, changing nothing (LOUPE-005). */
export async function lookupLookalikes(fileId: number): Promise<LookalikeAnswer> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/photos/${fileId}/lookalikes?scope=${SCOPE}&page=${PAGE}`), { timeout: TIMEOUT_MS })
	if (!isLookalikeAnswer(data)) {
		throw new ApiResponseError('The look-up of copies and similar photos came without its groups; check the server\'s version.')
	}
	return data
}
