// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startBlobDownload } from '../../../src/download/blob-download.ts'
import { fakeScheduler } from '../fake-scheduler.ts'

afterEach(() => vi.restoreAllMocks())

describe('a download of bytes the page holds', () => {
	// spec: EDIT-008.13
	it('hands the file to the browser under its name, and frees it once the browser has it', async () => {
		const blobs: Blob[] = []
		const revoked: string[] = []
		vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => `blob:${blobs.push(blob as Blob)}`)
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url))
		const clicked: string[][] = []
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function(this: HTMLAnchorElement) {
			clicked.push([this.getAttribute('href')!, this.download])
		})
		const { schedule, fire } = fakeScheduler()

		startBlobDownload(Uint8Array.of(1, 2, 3), 'A & B.jpg', 'image/jpeg', schedule)

		expect(clicked).toEqual([['blob:1', 'A & B.jpg']])
		expect(blobs[0]!.type).toBe('image/jpeg')
		expect(new Uint8Array(await blobs[0]!.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3))
		expect(document.querySelector('a[download]')).toBeNull()
		expect(revoked).toEqual([])
		fire()
		expect(revoked).toEqual(['blob:1'])
	})
})
