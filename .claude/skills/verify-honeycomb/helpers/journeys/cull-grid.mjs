// Journey cull-grid: log in, upload a RAW+JPEG pair and a lone JPEG over WebDAV, cull the folder from the folders screen, see the grid.
import { chromium } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const { PORT, ADMIN_USER, ADMIN_PASSWORD, OUT } = process.env
const BASE = `http://localhost:${PORT}`
const JPEG = readFileSync('/work/fixtures/landscape-600x400.jpg')
const RAW = Buffer.concat([Buffer.from('II*\0'), Buffer.alloc(512, 0x11), JPEG, Buffer.alloc(512, 0x22)])
const folder = `Verify ${Date.now().toString(36)}`
const log = []
/**
 * Records and prints one journey step.
 *
 * @param {string} text what the journey just did
 */
function step(text) {
	log.push(text)
	process.stdout.write(`${text}\n`)
}

const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
page.on('console', (m) => m.type() === 'error' && log.push(`console error: ${m.text()}`))
try {
	await page.goto(`${BASE}/index.php/login`)
	await page.getByLabel('Account name or email').fill(ADMIN_USER)
	await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD)
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await page.waitForURL(/\/apps\//)
	step('logged in through the login form')

	const token = await page.evaluate(() => window.OC.requestToken)
	const dav = (name) => `${BASE}/remote.php/dav/files/${ADMIN_USER}/${encodeURIComponent(folder)}${name ? `/${name}` : ''}`
	const headers = { requesttoken: token, 'X-Requested-With': 'XMLHttpRequest' }
	const mk = await page.request.fetch(dav(''), { method: 'MKCOL', headers })
	if (mk.status() !== 201) {
		throw new Error(`MKCOL ${mk.status()}`)
	}
	for (const [name, data] of [['IMG_0001.jpg', JPEG], ['IMG_0001.NEF', RAW], ['IMG_0002.jpg', JPEG]]) {
		const put = await page.request.put(dav(name), { data, headers })
		if (put.status() >= 300) {
			throw new Error(`PUT ${name} ${put.status()}`)
		}
	}
	step(`uploaded ${folder}: IMG_0001.jpg + IMG_0001.NEF + IMG_0002.jpg over WebDAV`)

	await page.goto(`${BASE}/index.php/apps/honeycomb/`)
	await page.screenshot({ path: `${OUT}/01-app-first-open.png` })
	// A first-time user has no library root: choose the uploaded folder as the root.
	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Add as root' }).click()
	await page.getByRole('button', { name: 'Show folders' }).click()
	step(`chose ${folder} as the library root and pressed Show folders`)
	await page.screenshot({ path: `${OUT}/02-folders-screen.png` })
	await page.getByText('2 of 2 photos open').waitFor()
	await page.getByRole('button', { name: 'Cull this folder' }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).waitFor()
	await grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).waitFor()
	const cells = await grid.getByRole('gridcell').count()
	if (cells !== 2) {
		throw new Error(`expected 2 tiles, got ${cells}`)
	}
	await page.screenshot({ path: `${OUT}/03-grid-two-tiles.png` })
	step('grid shows tile IMG_0001 (pair) and IMG_0002 (JPG only), 2 tiles')
	writeFileSync(`${OUT}/result.json`, JSON.stringify({ verdict: 'pass', folder, steps: log }, null, 2))
} catch (error) {
	await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {})
	writeFileSync(`${OUT}/result.json`, JSON.stringify({ verdict: 'fail', error: String(error), steps: log }, null, 2))
	process.stderr.write(`${error}\n`)
	process.exitCode = 1
} finally {
	await browser.close()
}
