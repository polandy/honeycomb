// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeAnswer } from '../logic/lookalikes.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { isLookalikeAnswer } from '../logic/lookalikes.ts'
import { API, ApiResponseError } from './core.ts'

/** The scope of the loupe's look-up: the photo's own folder, its sibling folders and its parent (DUPLICATES-009). */
const SCOPE = 'own,siblings,parent'

/** The copies and similar photos of the photo `fileId`, changing nothing; `signal` aborts the request (LOUPE-005). */
export async function lookupLookalikes(fileId: number, signal: AbortSignal): Promise<LookalikeAnswer> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/photos/${fileId}/lookalikes?scope=${SCOPE}`), { signal })
	if (!isLookalikeAnswer(data)) {
		throw new ApiResponseError('The look-up of copies and similar photos came without its groups; check the server\'s version.')
	}
	return data
}
