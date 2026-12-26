// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { TagLogEntry } from '../../../src/selection-folders/selection-folders-api.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { pictureResolver } from '../../../src/selection-folders/tag-pictures.ts'
import { useTagRun } from '../../../src/selection-folders/tag-run.ts'
import { useSidecarSync } from '../../../src/sidecars/sidecar-sync-run.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { CANONICAL_TIME, itemsOf } from '../logic/xmp/xmp-builders.ts'

const TIFF = '/Library/a/scan.tif'
const TAG = 'Selektion/trip-a-2010'

describe('step 1 through the sidecar writer', () => {
	// spec: SELFOLDERS-004.2, SELFOLDERS-004.13
	it('tags a TIFF end to end: its new sidecar holds the tag, and removal takes it off again', async () => {
		const files = new Map<string, { id: number, bytes: Uint8Array }>([[TIFF, { id: 10, bytes: new Uint8Array() }]])
		const byId = (id: number) => [...files].find(([, file]) => file.id === id)
		const failures: SidecarFailure[] = []
		let etag = 0
		const sync = useSidecarSync({
			lookupSidecars: async (ids) => ids.map((id) => {
				const bytes = byId(id)![1].bytes
				return { result: 'read' as const, bytes, etag: `e${etag}`, size: bytes.length, mtime: 1 }
			}),
			lookupXmpCache: async () => [],
			saveXmpCache: async () => undefined,
			lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => items.map((item) => {
				const path = 'path' in item ? item.path : byId(item.fileId)![0]
				const id = files.get(path)?.id ?? 50
				files.set(path, { id, bytes: item.bytes })
				etag += 1
				return { result: 'saved' as const, fileId: id, etag: `e${etag}`, size: item.bytes.length, mtime: 1 }
			}),
		}, () => CANONICAL_TIME, (failed) => failures.push(...failed))
		const answer = (entries: TagLogEntry[]) => ({ runId: 'run1', folders: [100], startedAt: 1, entries })
		const run = useTagRun({
			api: {
				start: async () => answer([]),
				log: async (_run, items) => answer(items.map((item) => ({ action: 'tagged', ...item, recordedAt: 1, removedAt: null }))),
				removed: async () => answer([]),
			},
			pictures: pictureResolver(
				async (ids) => new Map(ids.flatMap((id) => (byId(id) ? [[id, byId(id)![0]] as const] : []))),
				async () => [...files].map(([path, { id }]) => listingEntry(id, path)),
				() => DEFAULT_PAIRING_SETTINGS,
			),
			writable: () => true,
			read: sync.read,
			writeTags: sync.writeTags,
		}, (error) => {
			throw error
		})
		const target = { folderId: 100, fileId: 10, path: TIFF, tags: [TAG] }
		const tagsInSidecar = () => itemsOf(readXmp(files.get(`${TIFF}.xmp`)!.bytes), 'digiKam:TagsList')

		await run.start([target], [100])

		expect([run.status.value, run.report.value, failures]).toEqual(['done', { done: 1, failed: [] }, []])
		expect([...files.keys()]).toEqual([TIFF, `${TIFF}.xmp`])
		expect(tagsInSidecar()).toEqual([TAG])
		expect(files.get(TIFF)!.bytes).toHaveLength(0)

		await run.remove('run1', [target], [100])

		expect(run.status.value).toBe('done')
		expect(tagsInSidecar() ?? []).not.toContain(TAG)
	})
})
