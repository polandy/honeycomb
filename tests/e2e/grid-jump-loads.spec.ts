// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BACKGROUND_LOADS_IN_FLIGHT, IMAGE_LOADS_IN_FLIGHT, WARM_LOADS_IN_FLIGHT } from '../../src/logic/image-tiers.ts'
import { appSettled, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const IMAGES = '**/api/v1/image?*'
const WARM = '**/api/v1/previews'
const ADDRESS = `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [''], subfolders: true }))}`
const PHOTO_COUNT = 20_000
const FIRST_ID = 9_000_000
/** Rounds of background work served before the first jump, so the hashes and the warm-up hold their slots. */
const BACKGROUND_ROUNDS = 15
const JUMPS = [0.3, 0.6, 0.95]
/** The requests in flight when the jump comes, sent for the rows left behind. */
const STALE_ROUNDS = 1

/** Answers the entries request with `PHOTO_COUNT` photos a second apart, copies of the one real entry, none of them hashed. */
async function listPhotos(page: Page) {
	const root = `Jump ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await upload(page, `${root}/IMG_0.jpg`, withCaptureTime(JPEG, '2026:11:14 10:00:00'))
	await page.route(ENTRIES, async (route) => {
		const body = await (await route.fetch()).json() as { entries: { captureTime: number }[] }
		const [first] = body.entries
		const entries = first === undefined ? [] : Array.from({ length: PHOTO_COUNT }, (_, index) => ({ ...first, fileId: FIRST_ID + index, path: `/Jump/IMG_${index}.jpg`, captureTime: first.captureTime + index, visualHash: null, quality: null }))
		await route.fulfill({ json: { ...body, entries } })
	})
}

/**
 * A busy server: holds every image request and every warm-up request, which renders for seconds;
 * each round renders every held image request at once and waits until the browser holds `slots` requests again.
 * A rendered image is answered at once, as the browser's cache would, which routing turns off.
 */
async function holdRequests(page: Page) {
	const images = new Set<Route>()
	const rendered = new Set<string>()
	const warmUps: Route[] = []
	const answer = (route: Route) => route.fulfill({ body: JPEG, contentType: 'image/jpeg', headers: { 'Cache-Control': 'private, max-age=31536000, immutable' } }).catch(() => undefined)
	await page.route(WARM, (route) => {
		warmUps.push(route)
	})
	await page.route(IMAGES, async (route) => {
		const url = route.request().url()
		if (rendered.has(url)) {
			await answer(route)
		} else {
			images.add(route)
		}
	})
	page.on('requestfailed', (request) => {
		images.forEach((route) => route.request() === request && images.delete(route))
	})
	return {
		warmUps: () => warmUps.length,
		/** Answers every held image request, then waits until `slots` requests are held again or `done` holds. */
		async round(slots: number, done: () => Promise<boolean>): Promise<void> {
			const answering = [...images]
			images.clear()
			answering.forEach((route) => rendered.add(route.request().url()))
			await Promise.all(answering.map(answer))
			await expect.poll(async () => images.size + warmUps.length >= slots || await done()).toBe(true)
		},
	}
}

/** The photo numbers of the tiles in the grid's viewport. */
function visibleTiles(grid: Locator): Promise<number[]> {
	return grid.evaluate((scroller) => {
		const view = scroller.getBoundingClientRect()
		return [...scroller.querySelectorAll('[role="gridcell"]')]
			.filter((tile) => {
				const box = tile.getBoundingClientRect()
				return box.bottom > view.top && box.top < view.bottom
			})
			.map((tile) => Number(/^IMG_(\d+),/.exec(tile.getAttribute('aria-label') ?? '')![1]))
	})
}

/** The settled signal: every tile in the grid's viewport shows its decoded preview. */
function visibleSettled(grid: Locator): Promise<boolean> {
	return grid.evaluate((scroller) => {
		const view = scroller.getBoundingClientRect()
		const tiles = [...scroller.querySelectorAll('[role="gridcell"]')].filter((tile) => {
			const box = tile.getBoundingClientRect()
			return box.bottom > view.top && box.top < view.bottom
		})
		return tiles.length > 0 && tiles.every((tile) => {
			const image = tile.querySelector('img')
			return image !== null && image.complete && image.naturalWidth > 0
		})
	})
}

// spec: GRID-001.31
test('loads the visible tiles in a few render rounds after jumps to 30, 60 and 95 % while the photos are compared', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await listPhotos(page)
	const server = await holdRequests(page)
	await page.goto(ADDRESS)
	await page.reload()
	await appSettled(page)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid).toBeVisible()
	const settled = () => visibleSettled(grid)
	while (!await settled()) {
		await server.round(IMAGE_LOADS_IN_FLIGHT, settled)
	}
	for (let round = 0; round < BACKGROUND_ROUNDS; round++) {
		await server.round(BACKGROUND_LOADS_IN_FLIGHT, async () => false)
	}
	await expect(page.locator('.similarity-strip')).toContainText(/Comparing photos/)
	expect(server.warmUps()).toBeGreaterThan(0)

	const tileSlots = IMAGE_LOADS_IN_FLIGHT - WARM_LOADS_IN_FLIGHT
	for (const jump of JUMPS) {
		await grid.evaluate(async (scroller, at) => {
			scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * at
			await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		}, jump)
		const visible = await visibleTiles(grid)
		expect(visible.length).toBeGreaterThan(IMAGE_LOADS_IN_FLIGHT)
		expect(Math.min(...visible)).toBeGreaterThan(PHOTO_COUNT * (jump - 0.05))

		const bound = STALE_ROUNDS + Math.ceil(visible.length / tileSlots)
		let rounds = 0
		while (!await settled() && rounds <= 2 * bound) {
			await server.round(IMAGE_LOADS_IN_FLIGHT, settled)
			rounds++
		}
		const result = `${rounds} render rounds until the ${visible.length} visible tiles at ${jump * 100} % showed (budget ${bound})`
		test.info().annotations.push({ type: 'Render rounds until the visible tiles show', description: result })
		process.stdout.write(`${result}\n`)
		expect(await settled()).toBe(true)
		expect(rounds).toBeLessThanOrEqual(bound)
	}
})
