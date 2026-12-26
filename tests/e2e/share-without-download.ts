// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRequestContext } from '@playwright/test'

import { expect, request } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { JPEG } from './files.ts'
import { occ, PORT } from './server.ts'

/** Nextcloud's share permission bits: read alone, and everything but sharing on. */
export const SHARE = { READ: 1, EDIT: 15 } as const

/** A folder `ViewOnly <id>` with one JPEG that a new user shares with the admin, download off. */
export async function shareWithoutDownload(id: string, permissions: number = SHARE.READ) {
	const sharer = { username: `sharer-${id}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', sharer.username], { OC_PASS: sharer.password })
	const api: APIRequestContext = await request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, httpCredentials: { ...sharer, send: 'always' }, extraHTTPHeaders: { 'OCS-APIRequest': 'true' } })
	const shared = `ViewOnly ${id}`
	const dav = `/remote.php/dav/files/${sharer.username}/${shared}`
	expect((await api.fetch(dav, { method: 'MKCOL' })).status()).toBe(201)
	expect((await api.put(`${dav}/IMG_0001.jpg`, { data: JPEG })).status()).toBeLessThan(300)
	const attributes = JSON.stringify([{ scope: 'permissions', key: 'download', value: false }])
	const share = await api.post('/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json', { data: { path: `/${shared}`, shareWith: ADMIN.username, shareType: 0, permissions, attributes } })
	expect(share.status(), await share.text()).toBe(200)
	await api.dispose()
	return { sharer, shared }
}
