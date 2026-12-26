// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError, imageUrl, listEntries, listFolders, loadSettings, saveSettings, saveSettingsList, TrashBinOffError, trashPictures } from '../../src/api/index.ts'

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
	// spec: IMAGES-001.24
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

	// spec: DELETE-001.26
	it('sends the JPEG each RAW leaves behind and the subfolder names', async () => {
		vi.mocked(axios.post).mockResolvedValue({ data: { pictures: [] } })
		const left = { keep: [[9]], rawSubfolder: 'RAW', renderedSubfolder: 'JPEG' }

		await trashPictures(pictures, 'rawRemovable', left)

		expect(axios.post).toHaveBeenCalledWith('/index.php/apps/honeycomb/api/v1/trash', { pictures, expect: 'rawRemovable', ...left }, { signal: expect.any(AbortSignal) })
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
