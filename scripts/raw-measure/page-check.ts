// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens the built measuring page as a file in three browsers and measures two public samples; run by scripts/libraw-wasm/check.sh.
import type { BrowserType, Page } from '@playwright/test'

import { chromium, firefox, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { readSample, samplePath } from '../../tests/js/raw/samples.ts'

const PAGE = pathToFileURL(resolve(import.meta.dirname, '../../build/raw-measure/raw-measure.html')).href
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]
const MIN_TARGET = 44
// An upper bound for six decodes on a small CI runner; the check goes on as soon as the page is done.
const MEASURE_LIMIT_MS = 180_000
const ROW = /^\| \| \S.* \| DSCF00\d\d\.RAF \| [\d.]+ MB \| [\d.]+ s \| [\d.]+ s \| [\d.]+ MB \| (?:[\d.]+ MB|not reported) \|$/

/** Expects no sideways scrolling and full-size targets at every viewport. */
async function checkLayout(page: Page) {
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize(viewport)
		const { overflow, past, targets } = await page.evaluate(() => ({
			overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			past: [...document.body.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth).map(({ tagName }) => tagName),
			targets: [...document.querySelectorAll('input, button')].map((element) => element.getBoundingClientRect().height),
		}))
		assert.ok(overflow <= 0, `the page scrolls sideways at ${viewport.width} px`)
		assert.deepEqual(past, [], `elements reach past ${viewport.width} px`)
		assert.equal(targets.length, 2)
		assert.ok(targets.every((height) => height >= MIN_TARGET), `a target is lower than ${MIN_TARGET} px: ${targets}`)
	}
}

/** Uses the page as its reader does and prints the rows it gives. */
async function checkEngine(engine: BrowserType) {
	const browser = await engine.launch()
	try {
		const page = await browser.newPage()
		const requested: string[] = []
		page.on('request', (request) => requested.push(request.url()))
		await page.goto(PAGE)
		await checkLayout(page)

		const state = page.getByRole('status')
		const numbers = page.getByRole('textbox')
		await page.getByLabel('RAF file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo '.repeat(500)) })
		await state.getByText('This is not a RAW file').waitFor()
		assert.equal(await numbers.inputValue(), '')

		for (const form of ['lossless', 'uncompressed'] as const) {
			await page.getByLabel('RAF file').setInputFiles(samplePath(readSample(form)))
			await page.waitForFunction((file) => document.querySelector('textarea')?.value.includes(file), readSample(form).file, { timeout: MEASURE_LIMIT_MS })
		}
		const rows = (await numbers.inputValue()).trim().split('\n')
		assert.equal(rows.length, 2)
		rows.forEach((row) => assert.match(row, ROW))
		await checkLayout(page)

		await page.getByRole('button', { name: 'Copy the numbers' }).click()
		await state.getByText(/^Copied\.$|copy them by hand/).waitFor()
		assert.deepEqual(requested.filter((url) => url !== PAGE && !url.startsWith('blob:')), [], 'the page asked for more than itself')
		process.stdout.write(rows.map((row) => `ok   ${engine.name()} page: ${row}\n`).join(''))
	} finally {
		await browser.close()
	}
}

await Promise.all([chromium, webkit, firefox].map(checkEngine))
