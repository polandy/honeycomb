// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What `GET …/folders/{id}/contents-count` answers (ADR 0118). */
export interface FolderContentsCount {
	readonly photos: number
	readonly pairs: number
	readonly sidecars: number
	readonly others: number
	readonly subfolders: number
	readonly bytes: number
	readonly picked: number
	readonly shares: number
}

/** The codes of a trash's answer the client tells apart; `failed` stands for any other answer (ADR 0118). */
export const TRASH_RESULT = { TRASHED: 'trashed', PARTIAL: 'partial', NOT_FOUND: 'notFound', FAILED: 'failed' } as const

/** The codes of a restore's answer the client tells apart; `failed` stands for any other answer (ADR 0118). */
export const RESTORE_RESULT = { RESTORED: 'restored', CONFLICT: 'conflict', FAILED: 'failed' } as const
