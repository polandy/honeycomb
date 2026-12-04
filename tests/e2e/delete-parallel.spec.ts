// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { apiHeaders, createFolder, etagOf, JPEG, trashEntry, upload } from './files.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const TRASHBIN = `/remote.php/dav/trashbin/${ADMIN.username}`

// spec: DELETE-001.22
test('two photos of one name from two folders, trashed by two parallel requests, can both be restored', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const headers = await apiHeaders(page)
	const id = randomUUID().slice(0, 8)
	const files = []
	for (const folder of [`Parallel ${id} A`, `Parallel ${id} B`]) {
		await createFolder(page, folder)
		const path = `${folder}/IMG_${id}.jpg`
		files.push({ path, fileId: await upload(page, path, JPEG), etag: await etagOf(page, path) })
	}

	const answers = await Promise.all(files.map(({ fileId, etag }) => page.request.post(`${API}/trash`, { data: { pictures: [[{ fileId, etag }]] }, headers })))
	expect(await Promise.all(answers.map((answer) => answer.json()))).toEqual(files.map(({ fileId }) => ({ pictures: [[{ fileId, result: 'trashed' }]] })))

	for (const { path, fileId } of files) {
		const entry = await trashEntry(page, path)
		const restored = await page.request.fetch(entry, { method: 'MOVE', headers: { ...headers, Destination: `${TRASHBIN}/restore/${randomUUID()}` } })
		expect(restored.status(), await restored.text()).toBe(201)
		const back = await page.request.fetch(`/remote.php/dav/files/${ADMIN.username}/${path}`, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
		expect(await back.text()).toContain(`<oc:fileid>${fileId}</oc:fileid>`)
	}
})
