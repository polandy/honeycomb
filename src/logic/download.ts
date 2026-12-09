// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'

import { memberIds } from './pairing.ts'

/** The file ids a download of `pictures` sends, RAW first, with each picture's sidecars only `withSidecars` (DOWNLOAD-001.16). */
export function downloadIds(pictures: readonly Picture<{ readonly fileId: PictureId }>[], withSidecars: boolean): PictureId[][] {
	return pictures.map((picture) => withSidecars ? [...memberIds(picture), ...picture.sidecars.map((sidecar) => sidecar.fileId)] : memberIds(picture))
}
