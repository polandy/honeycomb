// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How much of the phone status line shows in words: all of them, the flags as icons, then the save state as an icon too, then the place without its total (LOUPE-001.40). */
export type StatusFit = typeof FIT_WORDS | typeof FIT_ICONS | typeof FIT_SAVE_ICON | typeof FIT_SHORT_PLACE

export const FIT_WORDS = 'words'
export const FIT_ICONS = 'icons'
const FIT_SAVE_ICON = 'saveIcon'
export const FIT_SHORT_PLACE = 'shortPlace'

/** The fits from the roomiest to the tightest, the order the line gives way in. */
export const STATUS_FITS: readonly StatusFit[] = [FIT_WORDS, FIT_ICONS, FIT_SAVE_ICON, FIT_SHORT_PLACE]

/** The first fit that does not overflow, the tightest when none does; `overflows` renders a fit and measures it. */
export async function settleStatusFit(overflows: (fit: StatusFit) => Promise<boolean>): Promise<StatusFit> {
	for (const fit of STATUS_FITS) {
		if (!await overflows(fit)) {
			return fit
		}
	}
	return STATUS_FITS[STATUS_FITS.length - 1]!
}
