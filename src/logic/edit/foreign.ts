// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditRead } from './crs.ts'

export const FOREIGN_STATE = { NONE: 'none', ELSEWHERE: 'elsewhere' } as const

/** Whether a sidecar holds settings of another program that honeycomb does not render (EDIT-004.19). */
export function foreignState({ foreign }: Pick<EditRead, 'foreign'>): typeof FOREIGN_STATE[keyof typeof FOREIGN_STATE] {
	return foreign.length === 0 ? FOREIGN_STATE.NONE : FOREIGN_STATE.ELSEWHERE
}
