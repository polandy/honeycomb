// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../logic/edit/schema.ts'

import { shownCrop, storedCrop } from '../logic/xmp/edit-merge.ts'

/** A crop drawn on the photo in one orientation, on the photo in another one. */
export function reorientedCrop(crop: Crop | null, from: number, to: number): Crop | null {
	return from === to ? crop : shownCrop(storedCrop(crop, from), to)
}
