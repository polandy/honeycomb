// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { computed } from 'vue'
import { PATH_BUDGET } from '../logic/folder-pairs.ts'
import { useMediaQuery } from './media-query.ts'

/** The widest phone screen, as the duplicates page switches to one column. */
const PHONE_MAX_PX = 767
/** The widest tablet screen; a laptop and a desktop are wider. */
const TABLET_MAX_PX = 1199

/** The most characters of a whole path at the window's width (DUPLICATES-004.10). */
export function usePathBudget() {
	const phone = useMediaQuery(`(max-width: ${PHONE_MAX_PX}px)`)
	const tablet = useMediaQuery(`(max-width: ${TABLET_MAX_PX}px)`)
	return computed(() => phone.value ? PATH_BUDGET.phone : tablet.value ? PATH_BUDGET.tablet : PATH_BUDGET.desktop)
}
