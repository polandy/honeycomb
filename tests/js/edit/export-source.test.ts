// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { describe, expect, it } from 'vitest'
import { ExportLoadError, loadExportSource } from '../../../src/edit/export-source.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, pairOf, photo, SIZE, sourceNamed } from './edit-fakes.ts'

const BYTES = Uint8Array.of(1, 2, 3)
const rawOf = (path = '/P/IMG_1.CR3') => pictureOf(listingEntry(1, path, { mime: 'image/x-dcraw' }))
const imageOf = (path: string, mime: string, fields: Partial<ListingEntry> = SIZE) => pictureOf(listingEntry(1, path, { mime, ...fields }))

/** The load over fakes; `decodes` says which URLs the browser opens. */
function loading({ decodes = () => true, fetchBytes = async () => BYTES, decode }: { decodes?: (url: string) => boolean, fetchBytes?: () => Promise<Uint8Array>, decode?: () => Promise<EditSource> } = {}) {
	const calls: string[] = []
	const closed: string[] = []
	const asked: { orientation: number, limit: number | undefined }[] = []
	const load = (picture: Parameters<typeof loadExportSource>[0], options: { signal?: AbortSignal, limit?: number } = {}) => loadExportSource(picture, {
		photos: {
			orientationOf: () => 6,
			urlOf: (shown, tier) => `${shown.baseName}/${tier}`,
			load: async (_picture, url, orientation, limit) => {
				calls.push(`decode ${url}`)
				asked.push({ orientation, limit })
				if (!decodes(url)) {
					throw new Error('cannot decode')
				}
				return decode === undefined ? sourceNamed(url, closed) : decode()
			},
		},
		fetchBytes: async (path) => {
			calls.push(`fetch ${path}`)
			return fetchBytes()
		},
		createUrl: () => 'blob:1',
		revokeUrl: (url) => void calls.push(`revoke ${url}`),
		...options,
	})
	return { load, calls, closed, asked }
}
const reasonOf = (work: Promise<unknown>) => work.then(() => 'loaded', (error: unknown) => (error instanceof ExportLoadError ? error.reason : error))

describe('the picture a copy is rendered from', () => {
	// spec: EDIT-008.10
	it.each([
		['the JPEG of a pair', pairOf(1), '/P/IMG_1.JPG'],
		['a lone JPEG', photo(1), '/P/IMG_1.JPG'],
		['a WebP the browser opens', imageOf('/P/A.webp', 'image/webp'), '/P/A.webp'],
	])('is %s, turned once as the loupe shows it, and its bytes', async (_what, picture, path) => {
		const { load, calls, asked } = loading()
		const { source, original } = await load(picture, { limit: 8192 })

		expect(calls).toEqual([`fetch ${path}`, 'decode blob:1', 'revoke blob:1'])
		expect(asked).toEqual([{ orientation: 6, limit: 8192 }])
		expect(source).toMatchObject({ kind: 'rendered', ...SIZE })
		expect(original).toBe(BYTES)
	})

	it('is the largest preview of a RAW, with the RAW\'s own bytes for the metadata', async () => {
		const { load, calls } = loading()
		const { original } = await load(rawOf())

		expect(calls).toEqual(['fetch /P/IMG_1.CR3', 'decode IMG_1/full'])
		expect(original).toBe(BYTES)
	})

	it('is the largest preview of an original the browser does not open', async () => {
		const { load, calls } = loading({ decodes: (url) => !url.startsWith('blob:') })
		await load(imageOf('/P/A.heic', 'image/heic'))

		expect(calls).toEqual(['fetch /P/A.heic', 'decode blob:1', 'revoke blob:1', 'decode A/full'])
	})

	it.each([
		['offline', 'without an answer', photo(1), { fetchBytes: () => Promise.reject(Object.assign(new Error('down'), { isAxiosError: true })) }],
		['not-loaded', 'when the server refuses', photo(1), { fetchBytes: () => Promise.reject(Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404 } })) }],
		['not-decoded', 'for a JPEG that does not decode', photo(1), { decodes: () => false }],
		['not-loaded', 'when the preview of a RAW does not come', rawOf(), { decodes: () => false }],
	] as const)('fails as %s %s', async (reason, _what, picture, options) => {
		expect(await reasonOf(loading(options).load(picture))).toBe(reason)
	})

	it('passes on that the browser has no canvas to turn it on', async () => {
		const { load } = loading({ decode: () => Promise.reject(new EditingUnavailableError('no 2D context')) })

		expect(await reasonOf(load(photo(1)))).toBeInstanceOf(EditingUnavailableError)
	})

	it('decodes nothing once it was stopped, and frees what was decoded meanwhile', async () => {
		const bytes = deferred<Uint8Array>()
		const early = new AbortController()
		const first = loading({ fetchBytes: () => bytes.promise })
		const stopped = reasonOf(first.load(photo(1), { signal: early.signal }))
		early.abort()
		bytes.resolve(BYTES)
		await stopped
		expect(first.calls).toEqual(['fetch /P/IMG_1.JPG'])

		const pixels = deferred<EditSource>()
		const late = new AbortController()
		const second = loading({ decode: () => pixels.promise })
		const left = reasonOf(second.load(photo(1), { signal: late.signal }))
		late.abort()
		pixels.resolve(sourceNamed('late', second.closed))
		await left
		expect(second.closed).toEqual(['late'])
	})
})
