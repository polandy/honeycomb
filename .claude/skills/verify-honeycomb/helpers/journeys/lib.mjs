// The shared steps of every journey: a new user per run, the login form, WebDAV uploads, the step log and result.json.
import { chromium } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const { PORT, ADMIN_USER, ADMIN_PASSWORD, OUT } = process.env
export const BASE = `http://localhost:${PORT}`
export const JPEG = readFileSync('/work/fixtures/landscape-600x400.jpg')
/** The stand-in RAW of `tests/e2e/files.ts`: a TIFF header around the JPEG. */
export const RAW = Buffer.concat([Buffer.from('II*\0'), Buffer.alloc(512, 0x11), JPEG, Buffer.alloc(512, 0x22)])
const log = []

/**
 * Records and prints one journey step.
 *
 * @param {string} text what the journey just did
 */
export function step(text) {
	log.push(text)
	process.stdout.write(`${text}\n`)
}

/**
 * Saves a numbered screenshot of the current state below the journey's evidence directory.
 *
 * @param {import('@playwright/test').Page} page the journey's page
 * @param {string} name the file name, e.g. `01-app-first-open.png`
 */
export async function shot(page, name) {
	await page.screenshot({ path: `${OUT}/${name}` })
}

/**
 * Creates a user through the OCS provisioning API as the run's admin; an existing one is kept.
 *
 * @param {import('@playwright/test').APIRequestContext} request any request context
 * @param {string} userid the new user's login name
 * @param {string} password the new user's password
 */
async function createUser(request, userid, password) {
	const authorization = `Basic ${Buffer.from(`${ADMIN_USER}:${ADMIN_PASSWORD}`).toString('base64')}`
	const response = await request.post(`${BASE}/ocs/v2.php/cloud/users?format=json`, {
		headers: { authorization, 'OCS-APIRequest': 'true' },
		form: { userid, password },
	})
	const code = (await response.json()).ocs.meta.statuscode
	// 102: the user exists, as for the fixed Immich user on a second run.
	if (code !== 200 && code !== 102) {
		throw new Error(`creating user ${userid}: OCS ${code}`)
	}
}

/**
 * Creates the user and logs in through the login form, like a person opening Nextcloud for the first time.
 *
 * @param {import('@playwright/test').Page} page the journey's page
 * @param {{ username: string, password: string }} user who logs in
 */
export async function logIn(page, user) {
	await createUser(page.request, user.username, user.password)
	await page.goto(`${BASE}/index.php/login`)
	await page.getByLabel('Account name or email').fill(user.username)
	await page.getByLabel('Password', { exact: true }).fill(user.password)
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await page.waitForURL(/\/apps\//)
	step(`created ${user.username} and logged in through the login form`)
}

/**
 * The logged-in user's WebDAV client: creates folders and puts files like any client.
 *
 * @param {import('@playwright/test').Page} page a logged-in page
 * @param {string} username whose files
 */
export async function webdav(page, username) {
	const headers = { requesttoken: await page.evaluate(() => window.OC.requestToken), 'X-Requested-With': 'XMLHttpRequest' }
	const url = (path) => `${BASE}/remote.php/dav/files/${username}/${path.split('/').map(encodeURIComponent).join('/')}`
	return {
		async mkcol(path) {
			const response = await page.request.fetch(url(path), { method: 'MKCOL', headers })
			if (response.status() !== 201) {
				throw new Error(`MKCOL ${path} ${response.status()}`)
			}
		},
		async put(path, data) {
			const response = await page.request.put(url(path), { data, headers })
			if (response.status() >= 300) {
				throw new Error(`PUT ${path} ${response.status()}`)
			}
		},
		async exists(path) {
			const response = await page.request.fetch(url(path), { method: 'PROPFIND', headers: { ...headers, Depth: '0' } })
			return response.status() === 207
		},
	}
}

/**
 * Runs a journey in a desktop browser and writes result.json with the verdict, the steps and the console errors.
 *
 * @param {(page: import('@playwright/test').Page) => Promise<object>} journey the steps; returns extra result fields
 * @param {import('@playwright/test').BrowserContextOptions} [options] the browser context, e.g. a fixed clock is set on the page
 */
export async function run(journey, options = {}) {
	const browser = await chromium.launch()
	const page = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...options })).newPage()
	page.on('console', (m) => m.type() === 'error' && log.push(`console error: ${m.text()}`))
	try {
		const extra = await journey(page)
		writeFileSync(`${OUT}/result.json`, JSON.stringify({ verdict: 'pass', ...extra, steps: log }, null, 2))
	} catch (error) {
		await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {})
		writeFileSync(`${OUT}/result.json`, JSON.stringify({ verdict: 'fail', error: String(error), steps: log }, null, 2))
		process.stderr.write(`${error}\n`)
		process.exitCode = 1
	} finally {
		await browser.close()
	}
}
