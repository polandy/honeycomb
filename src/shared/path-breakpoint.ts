// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PathBreakpoint } from '../logic/folder-pairs.ts'

import { computed } from 'vue'
import { useMediaQuery } from './media-query.ts'

/** The widest phone screen, as the duplicates page switches to one column. */
const PHONE_MAX_PX = 767
/** The widest tablet screen; a laptop and a desktop are wider. */
const TABLET_MAX_PX = 1199

/** The width class of the window, which sets how far a path is cut. */
export function usePathBreakpoint() {
	const phone = useMediaQuery(`(max-width: ${PHONE_MAX_PX}px)`)
	const tablet = useMediaQuery(`(max-width: ${TABLET_MAX_PX}px)`)
	return computed<PathBreakpoint>(() => phone.value ? 'phone' : tablet.value ? 'tablet' : 'desktop')
}
