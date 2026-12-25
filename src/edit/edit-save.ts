// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SidecarFailure, SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { EditContext, PictureEdit } from './edit-context.ts'

import { imageMember } from '../logic/image-tiers.ts'
import { logger } from '../shared/logger.ts'

const NOT_WRITTEN: SidecarFailureReason = 'failed'

/** Writes the edits and answers what failed; a write that breaks off counts as failed on the server, for every picture. */
export async function writeEdits(write: EditContext['write'], changes: readonly PictureEdit[], asRead = false): Promise<readonly SidecarFailure[]> {
	try {
		return await write(changes, asRead)
	} catch (error) {
		logger.error('Could not write the edit', { error })
		return changes.flatMap(({ picture }) => {
			const paths = picture.sidecars.length > 0 ? picture.sidecars : [imageMember(picture)]
			return paths.map(({ path }) => ({ picture, path, reason: NOT_WRITTEN }))
		})
	}
}
