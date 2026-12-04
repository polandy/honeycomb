// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { IMAGE_LOADS_IN_FLIGHT } from '../../src/logic/image-tiers.ts'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { watchInFlight } from './in-flight.ts'
import { trackRequests } from './server.ts'

const PHOTO_COUNT = 2000
const UPLOADS_AT_ONCE = 20
const TEST_TIMEOUT_MS = 600_000
const SCROLL_STEPS = 40
/** A tenth of the folder: the rendered rows are the viewport and its overscan, never the folder. */
const MOUNTED_LIMIT = PHOTO_COUNT / 10

const name = (number: number) => `IMG_${String(number).padStart(4, '0')}`

let drainRequests = async (): Promise<void> => {}

test.beforeEach(({ page }) => {
	drainRequests = trackRequests(page)
})

// SQLite refuses the next spec's `occ` while a request of this page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
})

// spec: GRID-001.25
test('scrolls a grid of 2,000 photos through the rendered rows only, with a few loads in flight', async ({ page }) => {
	test.setTimeout(TEST_TIMEOUT_MS)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Scroll ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (let start = 1; start <= PHOTO_COUNT; start += UPLOADS_AT_ONCE) {
		await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, (_, offset) => upload(page, `${folder}/${name(start + offset)}.jpg`, JPEG)))
	}
	await cullFolder(page, folder)
	const grid = page.getByRole('grid')
	const tiles = grid.getByRole('gridcell')
	await expect(grid.getByRole('gridcell', { name: new RegExp(`^${name(1)},`) })).toBeVisible()

	const watch = await watchInFlight(page)

	const top = await tiles.count()
	const frames = await grid.evaluate(async (scroller, steps) => {
		const gaps: number[] = []
		let last = performance.now()
		let ticking = requestAnimationFrame(function tick() {
			const now = performance.now()
			gaps.push(now - last)
			last = now
			ticking = requestAnimationFrame(tick)
		})
		const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		const longest = { tiles: 0 }
		const range = scroller.scrollHeight - scroller.clientHeight
		for (let step = 1; step <= steps; step++) {
			scroller.scrollTop = range * step / steps
			await frame()
			longest.tiles = Math.max(longest.tiles, scroller.querySelectorAll('[role="gridcell"]').length)
		}
		cancelAnimationFrame(ticking)
		return { gaps, mounted: longest.tiles }
	}, SCROLL_STEPS)
	const mounted = Math.max(top, frames.mounted)

	await expect(grid.getByRole('gridcell', { name: new RegExp(`^${name(PHOTO_COUNT)},`) })).toBeVisible()
	await expect(grid.getByRole('gridcell', { name: new RegExp(`^${name(1)},`) })).toHaveCount(0)
	expect(mounted).toBeLessThan(MOUNTED_LIMIT)
	const peak = watch.peak()
	const requested = watch.requested()
	expect(requested, 'the listener saw the scroll load images').toBeGreaterThan(0)
	expect(peak).toBeGreaterThan(0)
	expect(peak).toBeLessThanOrEqual(IMAGE_LOADS_IN_FLIGHT)

	const gaps = frames.gaps.slice(1).sort((a, b) => a - b)
	const results = {
		'Tiles rendered at the top, most while scrolling': `${top}, ${mounted} of ${PHOTO_COUNT}`,
		'Image loads in flight while scrolling, peak': `${peak} (limit ${IMAGE_LOADS_IN_FLIGHT})`,
		'Distinct image requests while scrolling': `${requested}`,
		'Frames while scrolling, median and slowest': `${gaps[Math.floor(gaps.length / 2)]!.toFixed(1)} ms, ${gaps.at(-1)!.toFixed(1)} ms (${gaps.length} frames)`,
	}
	for (const [type, description] of Object.entries(results)) {
		test.info().annotations.push({ type, description })
		process.stdout.write(`${type}: ${description}\n`)
	}
})
