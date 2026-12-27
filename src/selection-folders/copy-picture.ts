// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ThumbPhoto } from '../edit/thumb-edits.ts'
import type { MemberFacts } from './copy-class.ts'

import { imageUrl } from '../api/listing.ts'
import { etagVersion } from '../logic/duplicates.ts'

const THUMBNAIL_SIZE = 256

/** The photo of a member with the sidecars of its picture, whose edit its thumbnail shows. */
export const thumbPhoto = (member: MemberFacts, sidecars: readonly { readonly fileId: number }[] = []): ThumbPhoto => ({ fileId: member.fileId, etag: member.etag, folder: member.path.slice(0, Math.max(0, member.path.lastIndexOf('/'))), sidecarIds: sidecars.map(({ fileId }) => fileId) })

/** The preview URL of a member's thumbnail. */
export const thumbnailUrl = (member: MemberFacts) => imageUrl(member.fileId, THUMBNAIL_SIZE, etagVersion(member.etag ?? ''))
