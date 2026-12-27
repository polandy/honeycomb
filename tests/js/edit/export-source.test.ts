// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { RenderLimit } from '../../../src/logic/edit/export-size.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'

import axios from '@nextcloud/axios'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NothingToDownloadError } from '../../../src/api/index.ts'
import { ExportLoadError, loadExportSource } from '../../../src/edit/export-source.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, pairOf, photo, SIZE, sourceNamed, squareLimit } from './edit-fakes.ts'

const BYTES = Uint8Array.of(1, 2, 3)
const rawOf = (path = '/P/IMG_1.CR3') => pictureOf(listingEntry(1, path, { mime: 'image/x-dcraw' }))
const imageOf = (path: string, mime: string, fields: Partial<ListingEntry> = SIZE) => pictureOf(listingEntry(1, path, { mime, ...fields }))

/** The load over fakes; `decodes` says which URLs the browser opens. */
function loading({ decodes = () => true, fetchBytes = async () => BYTES, decode, check = async () => undefined }: { decodes?: (url: string) => boolean, fetchBytes?: () => Promise<Uint8Array<ArrayBuffer>>, decode?: () => Promise<EditSource>, check?: () => Promise<unknown> } = {}) {
	const checked: unknown[] = []
	const calls: string[] = []
	const closed: string[] = []
	const asked: { orientation: number, limit: RenderLimit | undefined }[] = []
	const load = (picture: Parameters<typeof loadExportSource>[0], options: { signal?: AbortSignal, limit?: RenderLimit } = {}) => loadExportSource(picture, {
		photos: {
			orientationOf: () => 6,
			fullUrlOf: (shown) => `${shown.baseName}/full`,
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
		check: async (pictures) => {
			checked.push(pictures)
			return check()
		},
		createUrl: () => 'blob:1',
		revokeUrl: (url) => void calls.push(`revoke ${url}`),
		...options,
	})
	return { load, calls, closed, asked, checked }
}
afterEach(() => void vi.restoreAllMocks())
const nothing = () => false
const reasonOf = (work: Promise<unknown>) => work.then(() => 'loaded', (error: unknown) => (error instanceof ExportLoadError ? error.reason : error))

describe('the picture a copy is rendered from', () => {
	// spec: EDIT-008.10
	it.each([
		['the JPEG of a pair', pairOf(1), '/P/IMG_1.JPG'],
		['a lone JPEG', photo(1), '/P/IMG_1.JPG'],
		['a HEIC the browser opens', imageOf('/P/A.heic', 'image/heic'), '/P/A.heic'],
	])('is %s, turned once as the loupe shows it, and its bytes', async (_what, picture, path) => {
		const { load, calls, asked } = loading()
		const { source, original } = await load(picture, { limit: squareLimit(8192) })

		expect(calls).toEqual([`fetch ${path}`, 'decode blob:1', 'revoke blob:1'])
		expect(asked).toEqual([{ orientation: 6, limit: squareLimit(8192) }])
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
		['not-decoded', 'for a JPEG that does not decode', photo(1), { decodes: nothing }],
		['not-loaded', 'when the preview of a RAW does not come', rawOf(), { decodes: nothing }],
	] as const)('fails as %s %s', async (reason, _what, picture, options) => {
		expect(await reasonOf(loading(options).load(picture))).toBe(reason)
	})

	// spec: EDIT-008.19
	it.each([
		['a JPEG', photo(1), 1],
		['a RAW', rawOf(), 1],
	])('reads neither the original nor the preview of %s whose original may not be taken out', async (_what, picture, fileId) => {
		const { load, calls, checked } = loading({ check: () => Promise.reject(new NothingToDownloadError('none')) })

		expect(await reasonOf(load(picture))).toBe('no-download')
		expect(checked).toEqual([[[fileId]]])
		expect(calls).toEqual([])
	})

	it('reads no original once it was stopped during the check', async () => {
		const answer = deferred<unknown>()
		const stop = new AbortController()
		const { load, calls } = loading({ check: () => answer.promise })
		const stopped = reasonOf(load(photo(1), { signal: stop.signal }))
		stop.abort()
		answer.resolve(undefined)
		await stopped
		expect(calls).toEqual([])
	})

	// spec: EDIT-008.19
	it.each([
		['offline', 'without an answer', Object.assign(new Error('down'), { isAxiosError: true })],
		['not-loaded', 'when the server fails', Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500 } })],
	])('fails as %s and reads no original when the check ends %s', async (reason, _what, error) => {
		const { load, calls } = loading({ check: () => Promise.reject(error) })

		expect(await reasonOf(load(photo(1)))).toBe(reason)
		expect(calls).toEqual([])
	})

	it('passes on that the browser has no canvas to turn it on', async () => {
		const { load } = loading({ decode: () => Promise.reject(new EditingUnavailableError('no 2D context')) })

		expect(await reasonOf(load(photo(1)))).toBeInstanceOf(EditingUnavailableError)
	})

	it('decodes nothing once it was stopped, and frees what was decoded meanwhile', async () => {
		const bytes = deferred<Uint8Array<ArrayBuffer>>()
		const early = new AbortController()
		const first = loading({ fetchBytes: () => bytes.promise })
		const stopped = reasonOf(first.load(photo(1), { signal: early.signal }))
		await flushPromises()
		early.abort()
		bytes.resolve(BYTES)
		await stopped
		expect(first.calls).toEqual(['fetch /P/IMG_1.JPG'])

		const pixels = deferred<EditSource>()
		const late = new AbortController()
		const second = loading({ decode: () => pixels.promise })
		const left = reasonOf(second.load(photo(1), { signal: late.signal }))
		await flushPromises()
		late.abort()
		pixels.resolve(sourceNamed('late', second.closed))
		await left
		expect(second.closed).toEqual(['late'])
	})
})

describe('the original from the server', () => {
	/** A load that asks the server, and what the browser is given. */
	function fromServer(options: { signal?: AbortSignal, onProgress?: (loaded: number, total: number | null) => void } = {}) {
		const blobs: Blob[] = []
		const revoked: string[] = []
		vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
			blobs.push(blob as Blob)
			return 'blob:own'
		})
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url))
		const work = loadExportSource(photo(1), { check: async () => undefined, photos: { orientationOf: () => 1, fullUrlOf: () => 'full', load: async (_picture, url) => sourceNamed(url) }, ...options })
		return { work, blobs, revoked }
	}

	// spec: EDIT-008.10
	it('is read as bytes, with its progress and the signal that stops it, and its URL is freed', async () => {
		const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: BYTES.buffer })
		const progress: [number, number | null][] = []
		const { signal } = new AbortController()
		const { work, blobs, revoked } = fromServer({ signal, onProgress: (...step) => void progress.push(step) })
		const { original } = await work

		const [url, config] = get.mock.calls[0]!
		expect(url).toMatch(/dav\/files\/.*\/P\/IMG_1\.JPG$/)
		expect(config).toMatchObject({ responseType: 'arraybuffer', signal })
		config!.onDownloadProgress!({ loaded: 5, total: 10, bytes: 5, lengthComputable: true })
		config!.onDownloadProgress!({ loaded: 7, bytes: 2, lengthComputable: false })
		expect(progress).toEqual([[5, 10], [7, null]])
		expect(original).toEqual(BYTES)
		expect([blobs[0]!.type, blobs[0]!.size]).toEqual(['image/jpeg', 3])
		expect(revoked).toEqual(['blob:own'])
	})

	it('is read without a signal or a listener too', async () => {
		const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: BYTES.buffer })
		await fromServer().work

		const config = get.mock.calls[0]![1]!
		expect(config).not.toHaveProperty('signal')
		expect(() => config.onDownloadProgress!({ loaded: 1, bytes: 1, lengthComputable: false })).not.toThrow()
	})
})
