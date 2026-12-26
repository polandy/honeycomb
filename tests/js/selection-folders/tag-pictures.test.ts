// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { isPairable, pictureResolver } from '../../../src/selection-folders/tag-pictures.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const target = (fileId: number, path: string) => ({ folderId: 100, fileId, path, tags: ['t'] })

/** A user's files by id; a listing shows the files that lie in the folder now. */
function files(now: Record<number, string>, refused: Record<string, number> = {}) {
	const listed: string[] = []
	const entries = Object.entries(now).map(([id, path]): ListingEntry => listingEntry(Number(id), path))
	const lookUp = pictureResolver(
		async (fileIds) => new Map(fileIds.filter((id) => id in now).map((id) => [id, now[id]!])),
		async (folder) => {
			listed.push(folder)
			if (folder in refused) {
				throw Object.assign(new Error('refused'), { response: { status: refused[folder] } })
			}
			return entries.filter((entry) => entry.path.slice(0, entry.path.lastIndexOf('/')) === (folder === '/' ? '' : folder))
		},
		() => DEFAULT_PAIRING_SETTINGS,
	)
	return { lookUp, listed }
}

describe('pictureResolver', () => {
	// spec: SELFOLDERS-004.2
	it('finds the picture of each target in a listing of its folder, once per folder over one lookup', async () => {
		const { lookUp, listed } = files({ 10: '/Library/a/IMG_1.jpg', 11: '/Library/a/IMG_1.dng', 12: '/Library/a/IMG_2.jpg', 1: '/Selection/016-IMG_1.jpg' })
		const resolve = lookUp()

		const found = await resolve([target(10, '/Library/a/IMG_1.jpg'), target(1, '/Selection/016-IMG_1.jpg')])
		const later = await resolve([target(12, '/Library/a/IMG_2.jpg')])

		expect(listed).toEqual(['/Library/a', '/Selection'])
		expect([found.get(10)?.rendered?.fileId, found.get(10)?.raw?.fileId]).toEqual([10, 11])
		expect(found.get(1)?.rendered?.fileId).toBe(1)
		expect(later.get(12)?.rendered?.fileId).toBe(12)
		await lookUp()([target(12, '/Library/a/IMG_2.jpg')])
		expect(listed).toEqual(['/Library/a', '/Selection', '/Library/a'])
	})

	// spec: SELFOLDERS-004.13
	it.each(['tif', 'TIFF', 'png'])('finds a .%s photo as a picture of its own, with only the sidecar named after it', async (extension) => {
		const path = `/Library/a/IMG_1.${extension}`
		const { lookUp } = files({ 10: path, 11: '/Library/a/IMG_1.dng', 12: `${path}.xmp`, 13: '/Library/a/IMG_1.xmp', 14: '/Library/a/IMG_1.jpg' })

		const picture = (await lookUp()([target(10, path)])).get(10)

		expect(picture?.rendered?.path).toBe(path)
		expect(picture?.raw).toBeNull()
		expect(picture?.sidecars.map((sidecar) => sidecar.fileId)).toEqual([12])
	})

	// spec: SELFOLDERS-004.13
	it('finds a moved and a renamed photo where it lies now, and leaves out a deleted one', async () => {
		const { lookUp, listed } = files({ 10: '/Library/b/IMG_1.jpg', 11: '/Library/a/renamed.jpg' })

		const found = await lookUp()([target(10, '/Library/a/IMG_1.jpg'), target(11, '/Library/a/IMG_2.jpg'), target(12, '/Library/a/GONE.jpg')])

		expect(found.get(10)?.rendered?.path).toBe('/Library/b/IMG_1.jpg')
		expect(found.get(11)?.rendered?.path).toBe('/Library/a/renamed.jpg')
		expect(found.has(12)).toBe(false)
		expect(listed).toEqual(['/Library/b', '/Library/a'])
	})

	// spec: SELFOLDERS-004.9
	it('answers null for a photo in a folder the server refuses to list, and still finds the others', async () => {
		const { lookUp } = files({ 10: '/ROOT.jpg', 11: '/Library/a/IMG_2.jpg' }, { '/': 403 })

		const found = await lookUp()([target(10, '/ROOT.jpg'), target(11, '/Library/a/IMG_2.jpg')])

		expect(found.get(10)).toBeNull()
		expect(found.get(11)?.rendered?.fileId).toBe(11)
	})

	// spec: SELFOLDERS-004.9
	it('fails the lookup on any other listing error, as the photos may still be there', async () => {
		const { lookUp } = files({ 10: '/Library/a/IMG_1.jpg' }, { '/Library/a': 500 })

		await expect(lookUp()([target(10, '/Library/a/IMG_1.jpg')])).rejects.toThrow('refused')
	})
})

describe('isPairable', () => {
	// spec: SELFOLDERS-005.14
	it('knows the extensions of the pairing in any case, and no TIFF or PNG', () => {
		expect(['/a/1.JPG', '/a/1.dng', '/a/1.tif', '/a/1.png', '/a/none'].map((path) => isPairable(path, DEFAULT_PAIRING_SETTINGS))).toEqual([true, true, false, false, false])
	})
})
