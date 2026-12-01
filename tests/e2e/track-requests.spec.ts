// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { OPEN_REQUESTS, trackRequests } from './server.ts'

const HELD = '/status.php?held'

// A drain that ends in a test timeout must name what it waited for, or the timeout names only its last call.
test('names the requests the drain waits for and ends once they are answered', async ({ page }) => {
	const drain = trackRequests(page)
	await page.goto('/status.php')
	let release = (): void => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	await page.route(`**${HELD}`, async (route) => {
		await held
		await route.continue()
	})
	const sent = page.waitForEvent('request', (request) => request.url().endsWith(HELD))
	await page.evaluate((url) => {
		new Image().src = url
	}, HELD)
	await sent

	const drained = drain()

	expect(test.info().annotations).toContainEqual({ type: OPEN_REQUESTS, description: `GET ${HELD} (image)` })
	release()
	await drained
})

// Chromium reports neither an answer nor a failure for a request of a document the page has left (folders.spec.ts:162).
test('ends without waiting for a request of the document the page has left', async ({ page }) => {
	const drain = trackRequests(page)
	await page.goto('/status.php')
	await page.route(`**${HELD}`, () => new Promise<void>(() => {}))
	const sent = page.waitForEvent('request', (request) => request.url().endsWith(HELD))
	await page.evaluate((url) => {
		new Image().src = url
	}, HELD)
	await sent
	await page.reload()

	await drain()

	expect(test.info().annotations.filter((annotation) => annotation.type === OPEN_REQUESTS)).toEqual([])
})

// A navigation within the document sends no navigation request, so the document's requests stay open.
test('keeps waiting for a request across a navigation within the same document', async ({ page }) => {
	const drain = trackRequests(page)
	await page.goto('/status.php')
	let release = (): void => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	await page.route(`**${HELD}`, async (route) => {
		await held
		await route.continue()
	})
	const sent = page.waitForEvent('request', (request) => request.url().endsWith(HELD))
	await page.evaluate((url) => {
		new Image().src = url
	}, HELD)
	await sent
	const navigated = page.waitForEvent('framenavigated')
	await page.evaluate(() => history.pushState(null, '', '#same-document'))
	await navigated

	const drained = drain()

	expect(test.info().annotations).toContainEqual({ type: OPEN_REQUESTS, description: `GET ${HELD} (image)` })
	release()
	await drained
})

test('notes nothing when no request is open', async ({ page }) => {
	const drain = trackRequests(page)
	await page.goto('/status.php')

	await drain()

	expect(test.info().annotations.filter((annotation) => annotation.type === OPEN_REQUESTS)).toEqual([])
})
