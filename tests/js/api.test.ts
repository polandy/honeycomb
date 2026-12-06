// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, imageUrl, listEntries, listFolders, loadSettings, lookupEmbeddedXmp, lookupSidecars, saveSettings, saveSettingsList, TrashBinOffError, trashPictures } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({
	generateUrl: (url: string, params: Record<string, number> = {}) => `/index.php${url.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key]))}`,
}))

const ENTRY = {
	fileId: 7,
	path: '/P/A.JPG',
	size: 10,
	mtime: 1234,
	etag: 'e',
	mime: 'image/jpeg',
	captureTime: null,
	orientation: 1,
	width: 6000,
	height: 4000,
}

describe('listEntries', () => {
	// spec: LISTING-001.4
	it('lists a folder with its subfolders', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [ENTRY], truncated: true, total: 9 } })

		const listing = await listEntries('/Photos', true)

		expect(listing).toEqual({ entries: [ENTRY], truncated: true, total: 9, folders: [] })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/entries', { params: { path: '/Photos', subfolders: 1 }, signal: expect.any(AbortSignal) })
	})

	// spec: LISTING-001.1
	it('lists a folder alone without the subfolders parameter', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [], truncated: false, total: 0 } })

		await listEntries('', false)

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/entries', { params: { path: '' }, signal: expect.any(AbortSignal) })
	})

	// spec: LISTING-001.6
	it('sends the pairing settings the server pairs the pictures with', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [], truncated: false, total: 0 } })
		const pairing = { rawExtensions: ['nef'], renderedExtensions: ['jpg'], folderMode: { kind: 'separate-subfolders' as const, rawSubfolder: 'RAW', renderedSubfolder: 'JPG' } }

		await listEntries('/Photos', true, [], { pairing })

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/entries', { params: { path: '/Photos', subfolders: 1, rawExtensions: ['nef'], renderedExtensions: ['jpg'], rawSubfolder: 'RAW', renderedSubfolder: 'JPG' }, signal: expect.any(AbortSignal) })
	})

	// spec: LISTING-001.6
	it('leaves the subfolder names out in the same-folder mode', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [], truncated: false, total: 0 } })

		await listEntries('/Photos', false, [], { pairing: { rawExtensions: ['nef'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } } })

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/entries', { params: { path: '/Photos', rawExtensions: ['nef'], renderedExtensions: ['jpg'] }, signal: expect.any(AbortSignal) })
	})

	// spec: LISTING-001.19, XMP-008.12
	it('returns the folders with their path and permissions', async () => {
		const folders = [{ path: '/Photos/Team', permissions: 1 }, { path: '/Photos', permissions: 31 }]
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [ENTRY], truncated: false, total: 1, folders, fileId: 7 } })

		const listing = await listEntries('/Photos', true)

		expect(listing).toEqual({ entries: [ENTRY], truncated: false, total: 1, folders })
	})

	// spec: XMP-008.12
	it('drops a folder item of the wrong shape and keeps only path and permissions', async () => {
		const folders = [{ path: '/Photos' }, 'oops', { path: '/Photos/A', shared: false, permissions: 31, versions: true }]
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [], truncated: false, total: 0, folders } })

		const listing = await listEntries('/Photos', true)

		expect(listing.folders).toEqual([{ path: '/Photos/A', permissions: 31 }])
	})

	it.each([
		['no object', 'oops'],
		['no entries', { truncated: false }],
		['no truncated flag', { entries: [], total: 0 }],
		['no total', { entries: [], truncated: false }],
	])('rejects a response with %s', async (_case, data) => {
		vi.mocked(axios.get).mockResolvedValue({ data })

		await expect(listEntries('', false)).rejects.toThrow(ApiResponseError)
	})
})

describe('listFolders', () => {
	// spec: LISTING-003.1
	it('lists the child folders of a folder', async () => {
		const folders = [{ name: 'A', path: '/P/A', hasSubfolders: false, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 }]
		vi.mocked(axios.get).mockResolvedValue({ data: { folders } })

		expect(await listFolders('/P')).toEqual(folders)
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/folders', { params: { path: '/P' } })
	})

	// spec: LISTING-003.24
	it('sends the extension lists of the pairing settings', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { folders: [] } })

		await listFolders('/P', { rawExtensions: ['nef'], renderedExtensions: ['jpg', 'tif'] })

		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/folders', { params: { path: '/P', rawExtensions: ['nef'], renderedExtensions: ['jpg', 'tif'] } })
	})

	// spec: LISTING-003.10
	it('rejects a response without folders', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { entries: [] } })

		await expect(listFolders('')).rejects.toThrow(ApiResponseError)
	})
})

describe('loadSettings', () => {
	it('answers the stored settings as they came', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: { settings: { viKeys: true } } })

		await expect(loadSettings()).resolves.toEqual({ viKeys: true })
		expect(axios.get).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/settings')
	})

	it('refuses an answer that is no object', async () => {
		vi.mocked(axios.get).mockResolvedValue({ data: 'settings' })

		await expect(loadSettings()).rejects.toThrow(ApiResponseError)
	})
})

describe('saveSettings', () => {
	it('stores the whole settings', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: {} })

		await saveSettings({ viKeys: true })

		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/settings', { settings: { viKeys: true } })
	})
})

describe('saveSettingsList', () => {
	// spec: SETTINGS-001.31
	it('stores the whole list under its own name', async () => {
		vi.mocked(axios.put).mockResolvedValue({ data: {} })

		await saveSettingsList('moveRecent', ['/B', '/A'])

		expect(axios.put).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/settings/lists/moveRecent', { items: ['/B', '/A'] })
	})
})

describe('imageUrl', () => {
	// spec: IMAGES-001.1
	// spec: IMAGES-001.23
	it('names the file, the tier and the modification time as query parameters of one fixed path', () => {
		expect(imageUrl(7, 256, 1234)).toBe('/index.php/apps/honeycomb/api/v1/image?fileId=7&size=256&v=1234')
	})
})

describe('trashPictures', () => {
	const pictures = [[{ fileId: 7, etag: 'e7' }, { fileId: 8, etag: 'e8' }]]

	it('sends the pictures and returns the result of each file', async () => {
		const results = [[{ fileId: 7, result: 'trashed' }, { fileId: 8, result: 'locked' }]]
		vi.mocked(axios.post).mockResolvedValue({ data: { pictures: results } })

		expect(await trashPictures(pictures)).toEqual(results)
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/trash', { pictures }, { signal: expect.any(AbortSignal) })
	})

	// spec: DELETE-002.26, DELETE-003.11
	it('sends the expectation the server checks the flags against', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { pictures: [] } })

		await trashPictures(pictures, 'rawRemovable')

		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/trash', { pictures, expect: 'rawRemovable' }, { signal: expect.any(AbortSignal) })
	})

	it('refuses a response without a pictures array', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: {} })

		await expect(trashPictures(pictures)).rejects.toBeInstanceOf(ApiResponseError)
	})

	// spec: APP-004.4
	it('turns a 409 into its own error, since the trash bin is off and nothing was touched', async () => {
		vi.mocked(axios.post).mockRejectedValue(Object.assign(new Error('Conflict'), { response: { status: 409, data: { error: 'trash-bin-disabled' } } }))

		await expect(trashPictures(pictures)).rejects.toBeInstanceOf(TrashBinOffError)
	})

	it.each([new Error('Network Error'), Object.assign(new Error('Bad'), { response: { status: 400 } }), Object.assign(new Error('Conflict'), { response: { status: 409, data: { error: 'request' } } })])('passes any other error on', async (error) => {
		vi.mocked(axios.post).mockRejectedValue(error)

		await expect(trashPictures(pictures)).rejects.toBe(error)
	})
})

/** The bytes of a text, as a sidecar holds them. */
const bytesOf = (text: string) => new TextEncoder().encode(text)

describe('lookupSidecars', () => {
	// spec: XMP-003.34
	it('decodes the bytes of each read sidecar and keeps the other results', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { sidecars: [
			{ fileId: 9, result: 'read', content: btoa('<x/>'), etag: 'e', size: 4, mtime: 17 },
			{ fileId: 10, result: 'locked' },
		] } })

		const answers = await lookupSidecars([9, 10])

		expect(answers).toEqual([{ result: 'read', bytes: bytesOf('<x/>'), etag: 'e', size: 4, mtime: 17 }, { result: 'locked' }])
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/sidecars/lookup', { fileIds: [9, 10] })
	})

	it('asks in requests of at most 1,000 ids and asks nothing for none', async () => {
		vi.mocked(axios.post).mockImplementation(async (_url, body) => ({ data: { sidecars: (body as { fileIds: number[] }).fileIds.map(() => ({ result: 'notFound' })) } }))
		const ids = Array.from({ length: 1001 }, (_, index) => index)

		expect(await lookupSidecars(ids)).toHaveLength(1001)
		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: number[] }).fileIds.length)).toEqual([1000, 1])
		vi.mocked(axios.post).mockClear()
		expect(await lookupSidecars([])).toEqual([])
		expect(axios.post).not.toHaveBeenCalled()
	})

	// spec: XMP-002.20
	it('asks again for the deferred ids and loses and doubles none', async () => {
		const fits = 163
		vi.mocked(axios.post).mockImplementation(async (_url, body) => ({ data: { sidecars: (body as { fileIds: number[] }).fileIds.map((fileId, index) => (index < fits ? { fileId, result: 'read', content: btoa(String(fileId)), etag: `e${fileId}`, size: 1, mtime: 1 } : { fileId, result: 'deferred' })) } }))
		const ids = Array.from({ length: 1000 }, (_, index) => index + 1)

		const answers = await lookupSidecars(ids)

		expect(answers.map((answer) => (answer.result === 'read' ? new TextDecoder().decode(answer.bytes) : answer.result))).toEqual(ids.map(String))
		const asked = vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: number[] }).fileIds)
		expect(asked.flat().length).toBe(1000 + 837 + 674 + 511 + 348 + 185 + 22)
		expect(asked[1]).toEqual(ids.slice(fits))
	})

	// spec: XMP-002.20
	it('answers failed for an id deferred again in a request of its own', async () => {
		vi.mocked(axios.post).mockImplementation(async (_url, body) => ({ data: { sidecars: (body as { fileIds: number[] }).fileIds.map((fileId) => (fileId === 2 ? { fileId, result: 'deferred' } : { fileId, result: 'locked' })) } }))

		expect(await lookupSidecars([1, 2])).toEqual([{ result: 'locked' }, { result: 'failed' }])
		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: number[] }).fileIds)).toEqual([[1, 2], [2]])
	})

	// spec: XMP-003.32
	it('packs the ids by the listed sizes into requests of at most 8 MiB, an id without a size counting nothing', async () => {
		vi.mocked(axios.post).mockImplementation(async (_url, body) => ({ data: { sidecars: (body as { fileIds: number[] }).fileIds.map(() => ({ result: 'notFound' })) } }))
		const sizes = new Map([[1, 5 * 1024 * 1024], [2, 4 * 1024 * 1024]])

		expect(await lookupSidecars([1, 2, 3], sizes)).toHaveLength(3)
		expect(vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { fileIds: number[] }).fileIds)).toEqual([[1], [2, 3]])
	})

	it.each([
		['no sidecars array', {}],
		['another number of answers', { sidecars: [] }],
	])('rejects a response with %s', async (_case, data) => {
		vi.mocked(axios.post).mockResolvedValue({ data })

		await expect(lookupSidecars([1])).rejects.toThrow(ApiResponseError)
	})
})

describe('lookupEmbeddedXmp', () => {
	// spec: TAGS-002.15
	it('decodes each packet read, keeps the other results and rejects a response of another shape', async () => {
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { packets: [{ fileId: 9, result: 'read', content: btoa('<x/>') }, { fileId: 10, result: 'none' }] } })
		vi.mocked(axios.post).mockResolvedValueOnce({ data: { sidecars: [{ result: 'none' }] } })

		expect(await lookupEmbeddedXmp([9, 10])).toEqual([{ result: 'read', bytes: bytesOf('<x/>') }, { result: 'none' }])
		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/embedded-xmp/lookup', { fileIds: [9, 10] })
		await expect(lookupEmbeddedXmp([1])).rejects.toThrow(ApiResponseError)
	})
})
