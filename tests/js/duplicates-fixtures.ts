// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateFile, DuplicateGroup, DuplicateGroupPage } from '../../src/logic/duplicates.ts'

export const file = (name: string, role: DuplicateFile['role'] = 'rendered'): DuplicateFile => ({ fileId: 1, name, size: 10, etag: 'e', role })
export const copy = (lead: number, ...files: ReturnType<typeof file>[]) => ({ lead, folder: 'Photos', files, width: 1, height: 1, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: 0, colourLabel: null, tags: [], locked: false })

/** A group with a keeper by default. */
export function group(id: string, over: Partial<DuplicateGroup> = {}): DuplicateGroup {
	return { id, tier: 'exact', status: 'clear', reason: null, keeper: 0, rule: 'oldest', savedBytes: 100, copies: [copy(1, file(`${id}.jpg`)), copy(2, file(`${id}b.jpg`))], ...over }
}

/** The whole list as one page, as the server answers a list shorter than a page. */
export const pageOf = (groups: readonly DuplicateGroup[]): DuplicateGroupPage => ({ groups: [...groups], total: groups.length })

/** A copy in a selection or slideshow folder, locked on this page (DUPLICATES-006.13). */
export const lockedCopy = (lead: number, folder: string, ...files: ReturnType<typeof file>[]) => ({ ...copy(lead, ...files), folder, locked: true })
