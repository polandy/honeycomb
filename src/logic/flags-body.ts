// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecideOptions } from './picture-source.ts'

/** The body of a flag save, so what is measured is what is sent (XMP-008.20). */
export function flagsBody<Item>(flags: readonly Item[], order?: DecideOptions['order']) {
	return order === undefined ? { flags } : { flags, order }
}
