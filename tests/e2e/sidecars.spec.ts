// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { apiHeaders, createFolder, upload } from './files.ts'

const SAVED = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>'
const api = '/index.php/apps/honeycomb/api/v1/sidecars'

async function lookup(page: Page, fileId: number) {
	const response = await page.request.post(`${api}/lookup`, { data: { fileIds: [fileId] }, headers: await apiHeaders(page) })
	expect(response.status(), await response.text()).toBe(200)
	return (await response.json()).sidecars[0]
}

/** The bytes of each version the Versions app keeps of the file. */
async function versionContents(page: Page, fileId: number): Promise<string[]> {
	const headers = await apiHeaders(page)
	const url = `/remote.php/dav/versions/${ADMIN.username}/versions/${fileId}`
	const propfind = await page.request.fetch(url, { method: 'PROPFIND', headers: { ...headers, Depth: '1' } })
	expect(propfind.status(), await propfind.text()).toBe(207)
	const hrefs = [...(await propfind.text()).matchAll(/<d:href>([^<]+)<\/d:href>/g)].flatMap(([, href]) => href === undefined || href.endsWith(`/${fileId}/`) ? [] : [href])
	return Promise.all(hrefs.map(async (href) => (await page.request.get(href, { headers })).text()))
}

// spec: XMP-002.9
test('saves new bytes to a sidecar under the same file id and keeps the old ones as a version', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Sidecars ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileId = await upload(page, `${folder}/IMG_0001.NEF.xmp`, Buffer.from('<x:xmpmeta/>'))
	const read = await lookup(page, fileId)
	expect(Buffer.from(read.content, 'base64').toString()).toBe('<x:xmpmeta/>')

	const content = Buffer.from(SAVED).toString('base64')
	const response = await page.request.put(api, {
		data: { sidecars: [{ fileId, etag: read.etag, size: read.size, content }] },
		headers: await apiHeaders(page),
	})
	expect(response.status(), await response.text()).toBe(200)
	const [saved] = (await response.json()).sidecars
	expect(saved).toMatchObject({ result: 'saved', fileId })

	expect(await lookup(page, fileId)).toMatchObject({ result: 'read', fileId, content, etag: saved.etag })
	expect(await versionContents(page, fileId)).toContain('<x:xmpmeta/>')
})

// spec: XMP-002.24
test('names the file that holds a new sidecar\'s path when it answers changed', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Sidecars ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.JPG`, Buffer.from('jpeg'))
	const fileId = await upload(page, `${folder}/IMG_0001.JPG.xmp`, Buffer.from('<x:xmpmeta/>'))

	const response = await page.request.put(api, {
		data: { sidecars: [{ path: `/${folder}/IMG_0001.JPG.xmp`, content: Buffer.from(SAVED).toString('base64') }] },
		headers: await apiHeaders(page),
	})

	expect(response.status(), await response.text()).toBe(200)
	expect((await response.json()).sidecars).toEqual([{ result: 'changed', fileId }])
	expect(await lookup(page, fileId)).toMatchObject({ result: 'read', content: Buffer.from('<x:xmpmeta/>').toString('base64') })
})

// spec: XMP-002.14
test('refuses content that is no XMP packet and keeps the sidecar and its ETag', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Sidecars ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileId = await upload(page, `${folder}/IMG_0001.NEF.xmp`, Buffer.from('<x:xmpmeta/>'))
	const before = await lookup(page, fileId)

	const response = await page.request.put(api, {
		data: { sidecars: [{ fileId, etag: before.etag, size: before.size, content: '' }] },
		headers: await apiHeaders(page),
	})

	expect(response.status(), await response.text()).toBe(400)
	expect(await response.json()).toEqual({ error: 'request', reason: 'not-xmp' })
	expect(await lookup(page, fileId)).toMatchObject({ result: 'read', fileId, content: before.content, etag: before.etag })
})

// spec: XMP-002.19
test('refuses a save above the total size with 413 and keeps the sidecar and its ETag', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Sidecars ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileId = await upload(page, `${folder}/IMG_0001.NEF.xmp`, Buffer.from('<x:xmpmeta/>'))
	const before = await lookup(page, fileId)
	const packet = Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>${' '.repeat(1024 * 1024)}`.slice(0, 1024 * 1024)).toString('base64')
	const filler = Array.from({ length: 16 }, (_, index) => ({ path: `/${folder}/FILL_${index}.JPG.xmp`, content: packet }))

	const response = await page.request.put(api, {
		data: { sidecars: [{ fileId, etag: before.etag, size: before.size, content: packet }, ...filler] },
		headers: await apiHeaders(page),
	})

	expect(response.status(), await response.text()).toBe(413)
	expect(await response.json()).toEqual({ error: 'too-large' })
	expect(await lookup(page, fileId)).toMatchObject({ result: 'read', fileId, content: before.content, etag: before.etag })
})
