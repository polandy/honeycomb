// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** What the loupe needs of the server's look-up answer: the shown photo's copy group and its similar photos (DUPLICATES-009). */
export interface LookalikeAnswer {
	/** The group of the shown photo and its copies, the shown photo among them; null where there is none. */
	readonly copies: { readonly copies: readonly unknown[] } | null
	readonly similar: readonly { readonly fileId: number }[]
}

/** What the title row's chip shows (LOUPE-001.44). */
export type LookalikeChip
	= | { readonly kind: 'waiting' | 'checking' | 'failed' | 'none' }
		| { readonly kind: 'counts', readonly copies: number, readonly similar: number }

/** The kinds of the chip. */
export const CHIP_KIND = { WAITING: 'waiting', CHECKING: 'checking', FAILED: 'failed', NONE: 'none', FOUND: 'counts' } as const

/** Whether `value` has the shape of the look-up answer. */
export function isLookalikeAnswer(value: unknown): value is LookalikeAnswer {
	if (typeof value !== 'object' || value === null || !('similar' in value) || !('copies' in value)) {
		return false
	}
	const { copies, similar } = value
	const group = copies === null || (typeof copies === 'object' && 'copies' in copies && Array.isArray(copies.copies))
	return group && Array.isArray(similar) && similar.every((photo) => typeof photo === 'object' && photo !== null && 'fileId' in photo && typeof photo.fileId === 'number')
}
