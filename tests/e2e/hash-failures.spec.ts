// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { runHashing } from './duplicates.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const PAGE = '/index.php/apps/honeycomb/duplicates'
/** A root of its own: the skeleton's Photos folder would add its photos to the counts. */
const ROOT = 'Unreadable'
const SERVER_RUN_JOB = 'OCA\\Honeycomb\\BackgroundJob\\ComputeVisualHashes'
/** Bytes no preview provider can render, in a file named like a JPEG. */
const NO_PREVIEW = Buffer.from('not a picture, only a name that says so')

interface DuplicateRun { done: number, total: number, failed: number, failedPaths: string[] }
interface ServerRun { path: string, status: string, found: number, hashed: number, failed: number, failedPaths: string[] }

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `hashfail-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Runs the user's queued server hash run of `path` now, as cron would. */
function runServerRunOf(path: string): void {
	const jobs = JSON.parse(occ(['background-job:list', `--class=${SERVER_RUN_JOB}`, '--output=json'])) as { id: number, argument: string }[]
	const job = jobs.find(({ argument }) => {
		const parsed = JSON.parse(argument) as { userId: string, path: string }
		return parsed.userId === user.username && parsed.path === path
	})
	expect(job, `no ${SERVER_RUN_JOB} job for ${path}`).toBeDefined()
	occ(['background-job:execute', String(job?.id), '--force-execute'])
}

// spec: DUPLICATES-003.8, SERIES-011.4
test('a file without a preview ends the Duplicates run at its total and is listed as failed', async ({ page }) => {
	await createFolder(page, ROOT, user.username)
	await upload(page, `${ROOT}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'), user.username)
	await upload(page, `${ROOT}/broken.jpg`, NO_PREVIEW, user.username)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	const headers = await apiHeaders(page)

	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Scan library' }).click()
	runHashing()

	const first = (await (await page.request.get(`${API}/duplicates/run`, { headers })).json() as { run: DuplicateRun }).run
	expect(first).toMatchObject({ done: 2, total: 2, failed: 1, failedPaths: [`/${ROOT}/broken.jpg`] })

	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Scan library' }).click()
	runHashing()
	const second = (await (await page.request.get(`${API}/duplicates/run`, { headers })).json() as { run: DuplicateRun }).run
	expect(second).toMatchObject({ done: 2, total: 2, failed: 1, failedPaths: [`/${ROOT}/broken.jpg`] })

	const queued = await page.request.post(`${API}/visual-hashes/runs`, { data: { paths: [`/${ROOT}`] }, headers })
	expect(queued.status(), await queued.text()).toBe(200)
	runServerRunOf(`/${ROOT}`)
	const runs = (await (await page.request.get(`${API}/visual-hashes/runs`, { headers })).json() as { runs: ServerRun[] }).runs
	expect(runs).toEqual([expect.objectContaining({ path: `/${ROOT}`, status: 'done', found: 1, hashed: 0, failed: 1, failedPaths: [`/${ROOT}/broken.jpg`] })])
})
