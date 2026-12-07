// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { IMAGE_LOADS_IN_FLIGHT } from '../../src/logic/image-tiers.ts'
import { appSettled, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const IMAGES = '**/api/v1/image?*'
const WARM = '**/api/v1/previews'
const ADDRESS = `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [''], subfolders: true }))}`
const PHOTO_COUNT = 20_000
const FIRST_ID = 9_000_000
const SMALL_TIER = 256
/** Requests served before the jump: the first rows and the first hashes. */
const SERVED_BEFORE_JUMP = 40
const JUMP = 0.95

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

/** Holds every image request until `serve` answers the oldest, as a busy server does; a request the browser aborted meanwhile does not count. */
async function holdImages(page: Page) {
	const held: Route[] = []
	let arrived: () => void = () => undefined
	await page.route(IMAGES, (route) => {
		held.push(route)
		arrived()
	})
	return {
		/** Answers the oldest held request; resolves to its file id and tier, or null when the browser had dropped it. */
		async serve(): Promise<{ fileId: number, size: number } | null> {
			while (held.length === 0) {
				await new Promise<void>((resolve) => {
					arrived = resolve
				})
			}
			const route = held.shift()!
			const url = new URL(route.request().url())
			try {
				await route.fulfill({ body: JPEG, contentType: 'image/jpeg', headers: { 'Cache-Control': 'no-store' } })
			} catch {
				return null
			}
			return { fileId: Number(url.searchParams.get('fileId')), size: Number(url.searchParams.get('size')) }
		},
	}
}

// spec: GRID-001.31
test('loads the visible tiles first after a jump to 95 % while the photos are compared', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await page.route(WARM, (route) => route.fulfill({ json: [] }))
	await listPhotos(page)
	const images = await holdImages(page)
	await page.goto(ADDRESS)
	await page.reload()
	await appSettled(page)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid).toBeVisible()
	for (let served = 0; served < SERVED_BEFORE_JUMP;) {
		served += await images.serve() === null ? 0 : 1
	}
	await expect(page.locator('.similarity-strip')).toContainText(/Comparing photos/)

	const visible = await grid.evaluate(async (scroller, jump) => {
		scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * jump
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		const view = scroller.getBoundingClientRect()
		return [...scroller.querySelectorAll('[role="gridcell"]')]
			.filter((tile) => {
				const box = tile.getBoundingClientRect()
				return box.bottom > view.top && box.top < view.bottom
			})
			.map((tile) => Number(/^IMG_(\d+),/.exec(tile.getAttribute('aria-label') ?? '')![1]))
	}, JUMP)
	expect(visible.length).toBeGreaterThan(IMAGE_LOADS_IN_FLIGHT)
	expect(Math.min(...visible)).toBeGreaterThan(PHOTO_COUNT * (JUMP - 0.05))

	const waiting = new Set(visible.map((index) => FIRST_ID + index))
	const bound = visible.length + IMAGE_LOADS_IN_FLIGHT
	let served = 0
	while (waiting.size > 0 && served <= 2 * bound) {
		const answered = await images.serve()
		if (answered !== null) {
			served++
			if (answered.size === SMALL_TIER) {
				waiting.delete(answered.fileId)
			}
		}
	}
	const result = `${served} requests served until the ${visible.length} visible tiles had their previews (bound ${bound})`
	test.info().annotations.push({ type: 'Requests until the visible tiles show', description: result })
	process.stdout.write(`${result}\n`)
	expect(waiting.size).toBe(0)
	expect(served).toBeLessThanOrEqual(bound)
	for (const index of visible) {
		await expect(grid.getByRole('gridcell', { name: new RegExp(`^IMG_${index},`) }).locator('img')).toBeVisible()
	}
})
