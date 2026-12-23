// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { hashWorkerCount } from '../../src/logic/hash-workers.ts'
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
const QUIET_HASH = { method: 1, hash: '00ff00ff00ff00ff' }
/** The screens of GRID-001.31: the desktop, an iPad in landscape and a phone, each with the photos compared or already hashed. */
const SCREENS = [
	{ name: 'desktop 1440 px', viewport: { width: 1440, height: 900 } },
	{ name: 'iPad landscape 1194 px', viewport: { width: 1194, height: 834 } },
	{ name: 'phone 390 px', viewport: { width: 390, height: 844 } },
]
const LOADS = [{ name: 'while the photos are compared', compared: true }, { name: 'with every photo hashed', compared: false }]
/** The requests in flight when the jump comes, sent for the rows left behind. */
const STALE_ROUNDS = 1
/** The cores the page sees: one hash worker fewer (SERIES-004.6) fills the background's share beside the warm-up on any runner. */
const CORES = BACKGROUND_LOADS_IN_FLIGHT - WARM_LOADS_IN_FLIGHT + 1
/** A page with one hash worker, so a second hash waits for it. */
const TWO_CORES = 2

/** Answers the entries request with `PHOTO_COUNT` photos a second apart, copies of the uploaded one: none hashed while they are compared, each with the same quiet hash otherwise. */
async function listPhotos(page: Page, compared: boolean) {
	const root = `Jump ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await upload(page, `${root}/IMG_0.jpg`, withCaptureTime(JPEG, '2026:11:14 10:00:00'))
	await page.route(ENTRIES, async (route) => {
		const body = await (await route.fetch()).json() as { entries: { path: string, captureTime: number }[] }
		// The home also holds Nextcloud's skeleton video, which is never hashed.
		const photo = body.entries.find((entry) => entry.path.endsWith(`/${root}/IMG_0.jpg`))
		if (photo === undefined) {
			throw new Error(`The listing lacks the uploaded photo of ${root}`)
		}
		const entries = Array.from({ length: PHOTO_COUNT }, (_, index) => ({ ...photo, fileId: FIRST_ID + index, path: `/Jump/IMG_${index}.jpg`, captureTime: photo.captureTime + index, visualHash: compared ? null : QUIET_HASH, quality: null }))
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

for (const { name: screen, viewport } of SCREENS) {
	for (const { name: load, compared } of LOADS) {
		// spec: GRID-001.31
		test(`loads the visible tiles in a few render rounds after jumps to 30, 60 and 95 % on a ${screen} ${load}`, async ({ page }) => {
			await page.setViewportSize(viewport)
			const outcomes = await jumpsOf(page, compared)
			expect(outcomes).toHaveLength(JUMPS.length)
			expectWithinBudget(outcomes)
		})
	}
}

// spec: GRID-001.31
test('loads the visible tiles in a few render rounds after the jumps on a 1440 px desktop with two cores while the photos are compared', async ({ page }) => {
	await page.setViewportSize(SCREENS[0]!.viewport)
	const outcomes = await jumpsOf(page, true, TWO_CORES)
	expect(outcomes).toHaveLength(JUMPS.length)
	expectWithinBudget(outcomes)
})

/** Every jump ends with the visible tiles shown, within its budget of render rounds. */
function expectWithinBudget(outcomes: Awaited<ReturnType<typeof jumpsOf>>) {
	for (const { jump, rounds, bound, settled } of outcomes) {
		expect(settled, `the visible tiles show after the jump to ${jump * 100} %`).toBe(true)
		expect(rounds, `render rounds after the jump to ${jump * 100} %`).toBeLessThanOrEqual(bound)
	}
}

/** Jumps to each depth with the server holding every render; the rounds each took against their bound. */
async function jumpsOf(page: Page, compared: boolean, cores = CORES) {
	const outcomes: { jump: number, rounds: number, bound: number, settled: boolean }[] = []
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await page.addInitScript((cores) => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => cores }), cores)
	await listPhotos(page, compared)
	const server = await holdRequests(page)
	await page.goto(ADDRESS)
	await page.reload()
	await appSettled(page)
	expect(await page.evaluate(() => navigator.hardwareConcurrency)).toBe(cores)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid).toBeVisible()
	const settled = () => visibleSettled(grid)
	while (!await settled()) {
		await server.round(IMAGE_LOADS_IN_FLIGHT, settled)
	}
	if (compared) {
		for (let round = 0; round < BACKGROUND_ROUNDS; round++) {
			await server.round(Math.min(BACKGROUND_LOADS_IN_FLIGHT, WARM_LOADS_IN_FLIGHT + hashWorkerCount(cores)), async () => false)
		}
		await expect(page.locator('.similarity-strip')).toContainText(/Comparing photos/)
		expect(server.warmUps()).toBeGreaterThan(0)
	} else {
		await expect(page.locator('.similarity-strip')).toHaveCount(0)
	}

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
		outcomes.push({ jump, rounds, bound, settled: await settled() })
	}
	return outcomes
}
