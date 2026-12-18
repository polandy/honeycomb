// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'

import { describe, expect, it, vi } from 'vitest'
import { useLibraryCleanup } from '../../src/app/app-library-cleanup.ts'
import { rawFolder, rawPair } from './logic/raw-folders.ts'

/** The fresh listing of a folder, as the listing endpoint answers it. */
function entry(fileId: number, path: string, etag: string): ListingEntry {
	return { fileId, path, size: 1, etag, mtime: 0, mime: '', captureTime: null, orientation: null, width: null, height: null, camera: null, flag: null, keepRaw: null, flagUpdated: null, visualHash: null, quality: null, exposure: null, sidecarEtag: null }
}

describe('useLibraryCleanup', () => {
	// spec: DELETE-006.11
	it('seeds the JPEG sidecar from a fresh listing before both clean-ups hand their pictures to the one background delete', async () => {
		const folder = rawFolder(11, '/Photos/Trip', [rawPair(100, {}, true)])
		const listing = { list: vi.fn(async () => ({ listings: [{ entries: [entry(100, '/Photos/Trip/IMG_100.CR3', 'r100'), entry(101, '/Photos/Trip/IMG_100.JPG', 'j100'), entry(102, '/Photos/Trip/IMG_100.CR3.xmp', 'x100')] }] })) }
		const seed = vi.fn(async () => true)
		const start = vi.fn(async () => undefined)
		const refresh = vi.fn(async () => undefined)
		const { raws, rejects } = useLibraryCleanup(
			{ list: vi.fn(async () => ({ folders: [], truncated: false })), saveFlags: vi.fn(async () => ({ skipped: [] })) },
			{ list: vi.fn(async () => ({ folders: [folder], truncated: false })), saveFlags: vi.fn(async () => ({ skipped: [] })), keepRaws: vi.fn(async () => ({})) },
			{ toastError: vi.fn(), start, refresh, listing, seed, toast: { show: vi.fn(), showError: vi.fn() }, openTrashBin: vi.fn() },
		)

		await raws.start({ scope: 'folder', folder: { path: '/Photos/Trip', name: 'Trip' }, level: null, roots: ['/Photos'] })
		await raws.remove()
		await raws.start({ scope: 'folder', folder: { path: '/Photos/Trip', name: 'Trip' }, level: null, roots: ['/Photos'] })
		await raws.keepAll()

		expect(listing.list).toHaveBeenCalledWith({ paths: ['/Photos/Trip'], subfolders: false }, null)
		expect(seed).toHaveBeenCalledWith(expect.objectContaining({ baseName: 'IMG_100' }), '/Photos/Trip/IMG_100.JPG.xmp', expect.objectContaining({ fileId: 102 }))
		expect(start).toHaveBeenCalledWith([{ id: 100, folder: '/Photos/Trip', files: [{ fileId: 100, etag: 'r100' }, { fileId: 102, etag: 'x100' }], bytes: 2, keep: [101] }], expect.any(Map))
		expect(refresh).toHaveBeenCalledTimes(1)
		expect(rejects.step.value).toBe('closed')
	})
})
