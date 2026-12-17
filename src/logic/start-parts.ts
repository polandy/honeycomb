// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { packRequests } from './request-chunks.ts'

/** The most JSON one start request of a server job carries; a proxy in front of Nextcloud dropped a 150 KB start (DELETE-005.53). */
export const START_PART_BYTES = 16 * 1024

/** Room for the request's envelope around the items: the key, the brackets and a run id or part flag. */
const ENVELOPE_BYTES = 128

const encoder = new TextEncoder()

/** The items of a start cut, in order, into parts of at most `START_PART_BYTES` of JSON; an item over it goes alone (DELETE-005.53, XMP-009.25). */
export function startParts<T>(items: readonly T[]): T[][] {
	return packRequests(items, (item) => encoder.encode(JSON.stringify(item)).length + 1, { items: Number.MAX_SAFE_INTEGER, bytes: START_PART_BYTES - ENVELOPE_BYTES })
}
