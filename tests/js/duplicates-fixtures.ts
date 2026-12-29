// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeeperMergeApi } from '../../src/duplicates/keeper-merge.ts'
import type { DecisionDelta } from '../../src/logic/decision.ts'
import type { DuplicateFile, DuplicateGroup, DuplicateGroupPage, KeptReason } from '../../src/logic/duplicates.ts'
import type { SidecarLookupAnswer } from '../../src/logic/sidecar-sync.ts'

import { writeSidecar } from '../../src/logic/xmp/merge.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { mergeTags } from '../../src/logic/xmp/tags.ts'

export const file = (name: string, role: DuplicateFile['role'] = 'rendered'): DuplicateFile => ({ fileId: 1, name, size: 10, etag: 'e', role })
export const copy = (lead: number, ...files: ReturnType<typeof file>[]) => ({ lead, folder: 'Photos', files, width: 1, height: 1, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: 0, colourLabel: null, tags: [], locked: false, kept: null })

/** A group with a keeper by default. */
export function group(id: string, over: Partial<DuplicateGroup> = {}): DuplicateGroup {
	return { id, tier: 'exact', status: 'clear', reason: null, keeper: 0, rule: 'oldest', savedBytes: 100, copies: [copy(1, file(`${id}.jpg`)), copy(2, file(`${id}b.jpg`))], ...over }
}

/** The whole list as one page, as the server answers a list shorter than a page. */
export const pageOf = (groups: readonly DuplicateGroup[]): DuplicateGroupPage => ({ groups: [...groups], total: groups.length })

/** A copy in a selection or slideshow folder, locked on this page (DUPLICATES-006.13). */
export const lockedCopy = (lead: number, folder: string, ...files: ReturnType<typeof file>[]) => ({ ...copy(lead, ...files), folder, locked: true })

/** A copy the server says stays, with why (DUPLICATES-006.27). */
export const keptCopy = (lead: number, kept: KeptReason, ...files: ReturnType<typeof file>[]) => ({ ...copy(lead, ...files), kept })

const XMP_TIME = { epochMs: 1_700_000_000_000, offsetMinutes: 0 }

/** The XMP a file holds that states the decision and the tags. */
export function xmpOf(decision: DecisionDelta, tags: readonly string[] = []): Uint8Array {
	const packet = readXmp(writeSidecar(null, decision, true, XMP_TIME))
	return tags.length === 0 ? writeSidecar(null, decision, true, XMP_TIME) : serializeXmp(mergeTags(packet, { tags, removed: [] }), XMP_TIME)
}

/** The metadata reads of a fake server whose files, sidecars or JPEGs with embedded XMP, hold `xmp` by file id; `unreadable` sidecars are locked. */
export function xmpReads(xmp: Readonly<Record<number, Uint8Array>> = {}, unreadable: readonly number[] = []): Pick<KeeperMergeApi, 'lookupSidecars' | 'lookupEmbeddedXmp'> {
	return {
		lookupSidecars: async (ids) => ids.map((id): SidecarLookupAnswer => {
			const bytes = xmp[id]
			return unreadable.includes(id) ? { result: 'locked' } : bytes === undefined ? { result: 'notFound' } : { result: 'read', bytes, etag: `e${id}`, size: bytes.length, mtime: 1 }
		}),
		lookupEmbeddedXmp: async (ids) => ids.map((id) => {
			const bytes = xmp[id]
			return unreadable.includes(id) ? { result: 'locked' as const } : bytes === undefined ? { result: 'none' as const } : { result: 'read' as const, bytes }
		}),
	}
}
