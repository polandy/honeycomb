// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'

import { memberIds } from './pairing.ts'

/** The file ids a download of `pictures` sends: each picture's photo files, RAW first, never its sidecars (DOWNLOAD-001.16). */
export function downloadIds(pictures: readonly Picture<{ readonly fileId: PictureId }>[]): PictureId[][] {
	return pictures.map((picture) => memberIds(picture))
}
