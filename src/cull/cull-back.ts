// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { onScopeDispose } from 'vue'
import { parseLocation } from '../logic/cull-location.ts'

/** What the back button's address change needs: where it is heard, the address, and what leaving and staying do. */
export interface CullBackOptions {
	/** Runs `run` on each address change until the returned stop is called. */
	readonly listen: (run: () => void) => () => void
	readonly hash: () => string
	/** Whether a cull covers the folders list. */
	readonly open: () => boolean
	/** Leaves the cull; `stay` puts the address back when the user cancels. */
	readonly leave: (stay: () => void) => void
	readonly stay: () => void
}

/** Leaves the open cull when the address changed to one that names none, e.g. by the back button (XMP-008.22). */
export function useCullBack(options: CullBackOptions) {
	const stop = options.listen(() => {
		if (options.open() && parseLocation(options.hash()) === null) {
			options.leave(options.stay)
		}
	})
	onScopeDispose(stop, true)
}
