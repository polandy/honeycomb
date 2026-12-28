import type { RenderLimit } from '../logic/edit/export-size.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { exportSize, offeredSizes } from '../logic/edit/export-size.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { JPEG_TYPE } from './canvas-scale.ts'

/** The pixels a copy starts from before the photo is loaded: those a JPEG lists, null for another kind. */
export function listedPixels(picture: Picture<ListingEntry> | null, whole: Size | null, { edge }: RenderLimit): Size | null {
	const member = picture === null ? null : imageMember(picture)
	return whole === null || member?.mime !== JPEG_TYPE || member.width === null || member.height === null ? null : exportSize(whole, null, null, { edge, area: Infinity })
}

/** The sizes offered for the pixels, whose crop is in those of the whole photo (EDIT-008.4). */
export function croppedSizes(pixels: Size, whole: Size, crop: NonNullable<EditWrite['settings']>['crop'], limit: RenderLimit): ReturnType<typeof offeredSizes> {
	const [x, y] = [pixels.width / whole.width, pixels.height / whole.height]
	return offeredSizes(pixels, crop === null ? null : { ...crop, w: crop.w * x, h: crop.h * y }, limit)
}

/** The size asked for, or the photo's own where it is smaller than that. */
export function chosenSize<S extends { readonly id: string }>(sizes: readonly S[], wanted: S['id']): S {
	return sizes.find(({ id }) => id === wanted) ?? sizes[0]!
}

/** Whether the saved edit changes the photo, which names its copy. */
export function hasLook({ settings, source }: EditWrite): boolean {
	return settings !== null && !isNeutral(settings, source)
}
