// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Picture } from './pairing.ts'
import type { PictureId } from './picture-id.ts'

import { memberIds } from './pairing.ts'

/** Each file id of the pictures (RAW, photo and sidecars) to its picture, built once per listing; a member's id wins over a shared sidecar's, else the first picture listed. */
export function pictureIndex<T extends { readonly fileId: PictureId }>(pictures: readonly Picture<T>[]): ReadonlyMap<PictureId, Picture<T>> {
	const index = new Map<PictureId, Picture<T>>()
	const add = (fileId: PictureId, picture: Picture<T>) => index.has(fileId) || index.set(fileId, picture)
	pictures.forEach((picture) => memberIds(picture).forEach((fileId) => add(fileId, picture)))
	pictures.forEach((picture) => picture.sidecars.forEach(({ fileId }) => add(fileId, picture)))
	return index
}
