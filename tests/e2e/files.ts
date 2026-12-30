// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { ADMIN } from './admin.ts'
import { occ } from './server.ts'

export const MTIME = 1_700_000_000
export const JPEG = readFileSync('tests/fixtures/images/landscape-600x400.jpg')
/** A generated 2 s, 160 × 120 VP8 clip, which Playwright's Chromium plays without proprietary codecs. */
export const CLIP = readFileSync('tests/fixtures/video/clip-2s-160x120.webm')
/** A stand-in RAW: a TIFF header and sensor bytes around the embedded JPEG preview. */
export const RAW = Buffer.concat([Buffer.from('II*\0'), Buffer.alloc(512, 0x11), JPEG, Buffer.alloc(512, 0x22)])
/** A sidecar that states only the pick label, digiKam's 1 rejected and 3 picked. */
export const pickLabel = (label: number) => Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:digiKam="http://www.digikam.org/ns/1.0/" digiKam:PickLabel="${label}"/></rdf:RDF></x:xmpmeta>`)

const EXIF_DATE_TIME_LENGTH = 20
// An ASCII value of up to four bytes, its NUL included, sits in the entry itself.
const MAX_INLINE_SUB_SEC = 3

/** `jpeg` with an EXIF block whose DateTimeOriginal is `dateTime` (`YYYY:MM:DD HH:MM:SS`), so the photo gets a capture time, and with `orientation` as its IFD0 Orientation. */
export function withCaptureTime(jpeg: Buffer, dateTime: string, orientation: number | null = null, subSec: string | null = null): Buffer {
	return withExif(jpeg, captureTimeTiff(dateTime, orientation, subSec))
}

/** A stand-in RAW like `RAW` whose TIFF header holds `dateTime` as its DateTimeOriginal, which honeycomb reads (ADR 0061). */
export function rawWithCaptureTime(dateTime: string): Buffer {
	return Buffer.concat([captureTimeTiff(dateTime, null, null), Buffer.alloc(512, 0x11), JPEG, Buffer.alloc(512, 0x22)])
}

/** A TIFF whose IFD0 holds `orientation`, if given, and points to an Exif IFD with `dateTime` as DateTimeOriginal and `subSec`, if given, as SubSecTimeOriginal. */
function captureTimeTiff(dateTime: string, orientation: number | null, subSec: string | null): Buffer {
	if (subSec !== null && subSec.length > MAX_INLINE_SUB_SEC) {
		throw new Error(`a sub-second of at most ${MAX_INLINE_SUB_SEC} digits fits in its entry: ${subSec}`)
	}
	const ifd0Entries = orientation === null ? 1 : 2
	const exifIfd = 10 + ifd0Entries * 12 + 4
	const exifEntries = subSec === null ? 1 : 2
	const text = exifIfd + 2 + exifEntries * 12 + 4
	const tiff = Buffer.alloc(text + EXIF_DATE_TIME_LENGTH)
	tiff.write('II', 0, 'latin1')
	tiff.writeUInt16LE(42, 2)
	tiff.writeUInt32LE(8, 4)
	// IFD0: Orientation as SHORT if given, then the pointer to the Exif IFD.
	tiff.writeUInt16LE(ifd0Entries, 8)
	let entry = 10
	if (orientation !== null) {
		tiff.writeUInt16LE(0x0112, entry)
		tiff.writeUInt16LE(3, entry + 2)
		tiff.writeUInt32LE(1, entry + 4)
		tiff.writeUInt16LE(orientation, entry + 8)
		entry += 12
	}
	tiff.writeUInt16LE(0x8769, entry)
	tiff.writeUInt16LE(4, entry + 2)
	tiff.writeUInt32LE(1, entry + 4)
	tiff.writeUInt32LE(exifIfd, entry + 8)
	// Exif IFD: DateTimeOriginal as ASCII after it, then SubSecTimeOriginal as ASCII in its entry if given.
	tiff.writeUInt16LE(exifEntries, exifIfd)
	tiff.writeUInt16LE(0x9003, exifIfd + 2)
	tiff.writeUInt16LE(2, exifIfd + 4)
	tiff.writeUInt32LE(EXIF_DATE_TIME_LENGTH, exifIfd + 6)
	tiff.writeUInt32LE(text, exifIfd + 10)
	if (subSec !== null) {
		tiff.writeUInt16LE(0x9291, exifIfd + 14)
		tiff.writeUInt16LE(2, exifIfd + 16)
		tiff.writeUInt32LE(subSec.length + 1, exifIfd + 18)
		tiff.write(subSec, exifIfd + 22, 'latin1')
	}
	tiff.write(dateTime, text, 'latin1')
	return tiff
}

/** `jpeg` with `tiff` as its EXIF segment, right after the start marker. */
function withExif(jpeg: Buffer, tiff: Buffer): Buffer {
	const header = Buffer.from('Exif\0\0', 'latin1')
	const segment = Buffer.alloc(4)
	segment.writeUInt16BE(0xFFE1, 0)
	segment.writeUInt16BE(2 + header.length + tiff.length, 2)
	return Buffer.concat([jpeg.subarray(0, 2), segment, header, tiff, jpeg.subarray(2)])
}

const davUrl = (path: string, owner = ADMIN.username) => `/remote.php/dav/files/${owner}/${path}`

/** No keep-alive for a test's own requests: Apache closes an idle connection after 5 s, and a request reusing it that instant fails with ECONNRESET. */
const NO_KEEP_ALIVE = { Connection: 'close' }

/** The headers of a test's own request: the page's CSRF token, which the session's writes need, no keep-alive, and `extra`. */
export async function apiHeaders(page: Page, extra: Record<string, string> = {}): Promise<Record<string, string>> {
	return { requesttoken: (await page.locator('head').getAttribute('data-requesttoken')) ?? '', ...NO_KEEP_ALIVE, ...extra }
}

/** The flag of each JPEG of the folder by its path, as the listing carries it. */
export async function flagsOf(page: Page, folder: string) {
	const listing = await page.request.get('/index.php/apps/honeycomb/api/v1/entries', { params: { path: `/${folder}` }, headers: await apiHeaders(page) })
	const { entries } = await listing.json() as { entries: { path: string, flag: string | null }[] }
	return Object.fromEntries(entries.filter(({ path }) => path.endsWith('.jpg')).map(({ path, flag }) => [path.split('/').pop()!.replace('.jpg', ''), flag]))
}

/** Creates a folder in the files of `owner`, the admin by default; its parent must exist. */
export async function createFolder(page: Page, path: string, owner?: string): Promise<void> {
	const response = await page.request.fetch(davUrl(path, owner), { method: 'MKCOL', headers: await apiHeaders(page) })
	expect(response.status(), await response.text()).toBe(201)
}

/** Uploads `content` to the files of `owner`, the admin by default, with a fixed mtime and returns its file id. */
export async function upload(page: Page, path: string, content: Buffer, owner?: string): Promise<number> {
	const url = davUrl(path, owner)
	const headers = await apiHeaders(page)
	const put = await page.request.put(url, { data: content, headers: { ...headers, 'X-OC-MTime': String(MTIME) } })
	expect(put.status(), await put.text()).toBeLessThan(300)
	const propfind = await page.request.fetch(url, {
		method: 'PROPFIND',
		headers: { ...headers, Depth: '0' },
		data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
	})
	const fileId = /<oc:fileid>(\d+)<\/oc:fileid>/.exec(await propfind.text())?.[1]
	expect(fileId).toBeDefined()
	return Number(fileId)
}

/** Deletes the admin's file at `path` into the trash bin. */
export async function deleteFile(page: Page, path: string, owner?: string): Promise<void> {
	const response = await page.request.fetch(davUrl(path, owner), { method: 'DELETE', headers: await apiHeaders(page) })
	expect(response.status(), await response.text()).toBe(204)
}

/** The file id of the folder at `path` in the files of `owner`. */
export async function folderIdOf(page: Page, path: string, owner?: string): Promise<number> {
	const propfind = await page.request.fetch(davUrl(path, owner), {
		method: 'PROPFIND',
		headers: { ...await apiHeaders(page), Depth: '0' },
		data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
	})
	return Number(/<oc:fileid>(\d+)<\/oc:fileid>/.exec(await propfind.text())?.[1])
}

/** The ETag of the admin's file at `path`, as the listing reports it. */
export async function etagOf(page: Page, path: string): Promise<string> {
	const response = await page.request.fetch(davUrl(path), {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '0' }),
		data: '<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>',
	})
	const etag = /<d:getetag>&quot;(.+?)&quot;<\/d:getetag>/.exec(await response.text())?.[1]
	expect(etag).toBeDefined()
	return etag as string
}

/** The trash bin URL of the admin's file deleted from `path`. */
export async function trashEntry(page: Page, path: string): Promise<string> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${ADMIN.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	const entry = new RegExp(`<d:href>([^<]+)</d:href>(?:(?!</d:response>).)*?<nc:trashbin-original-location>${path}</nc:trashbin-original-location>`, 's').exec(await trash.text())?.[1]
	expect(entry).toBeDefined()
	return entry as string
}

/** Whether `owner`, the admin by default, has a file at `path`. */
export async function exists(page: Page, path: string, owner?: string): Promise<boolean> {
	const response = await page.request.fetch(davUrl(path, owner), { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '0' }) })
	return response.status() !== 404
}

/** How many files and folders `owner`'s folder at `path` holds, the admin's by default. */
export async function entryCount(page: Page, path: string, owner = ADMIN.username): Promise<number> {
	const response = await page.request.fetch(`/remote.php/dav/files/${owner}/${path}/`, { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '1' }) })
	expect(response.status(), await response.text()).toBe(207)
	return ((await response.text()).match(/<d:response>/g) ?? []).length - 1
}

/** The original locations of the trash bin of `owner`, the admin by default. */
export async function trashLocations(page: Page, owner = ADMIN.username): Promise<string> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${owner}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return trash.text()
}

/** Runs `body` with the admin's trash bin size at the JPEG's size; the web process caches app config that occ changes behind its back. */
export async function withSmallTrashBin(body: () => Promise<void>): Promise<void> {
	await occ(['user:setting', ADMIN.username, 'files_trashbin', 'trashbin_size', String(JPEG.length)])
	try {
		await body()
	} finally {
		await occ(['user:setting', '--delete', ADMIN.username, 'files_trashbin', 'trashbin_size'])
	}
}
