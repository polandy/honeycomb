// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PictureId } from './picture-id.ts'

/** The ids a flag request saved and skipped with the reason. */
export interface SavedFlags {
	readonly saved: readonly number[]
	readonly skipped: readonly { readonly fileId: PictureId, readonly reason: string }[]
}

/** Thrown when a later request of a bounded send fails: the answer of the requests saved, the items of the failed and unsent ones, and the failure as `cause`. */
export class PartialFlagsError<T> extends Error {
	constructor(readonly answer: SavedFlags, readonly unsent: readonly T[], cause: unknown) {
		super('A request of the flag save failed after earlier ones were saved.', { cause })
	}
}
