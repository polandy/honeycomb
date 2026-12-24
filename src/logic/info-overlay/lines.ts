// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../decision.ts'

/** The facts of the shown photo that the details state words. */
interface InfoFacts {
	readonly index: number
	readonly total: number
	readonly edited: boolean
	readonly name: string
	readonly captureTime: number | null
	readonly flag: Flag
	readonly rating: number
}

/** The detail lines as data; the component words them. */
export function infoLines({ index, total, edited, name, captureTime, flag, rating }: InfoFacts): Omit<InfoFacts, 'index' | 'total'> & { readonly position: Pick<InfoFacts, 'index' | 'total'> } {
	return { position: { index, total }, edited, name, captureTime, flag, rating }
}
