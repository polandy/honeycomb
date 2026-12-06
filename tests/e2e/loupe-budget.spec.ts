// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { budgetPhotos } from './budget-photos.ts'
import { PLAN_BUDGET_MS } from './budgets.ts'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, upload } from './files.ts'

const PHOTO_COUNT = 3
/** Slides the loupe holds on the first picture: it and the next. */
const SLIDES_AT_FIRST = 2

/** How the next key press showed an image: the time to the frame after it, and whether the image already loaded before the press was shown as it was. */
interface Paged {
	elapsedMs: number
	shownAsLoaded: boolean
}

/** Starts watching at the next key press until `alt`'s loupe tier is loaded and a frame has passed. */
function startTiming(page: Page, alt: string) {
	return page.evaluate((alt) => {
		const loaded = new Map([...document.querySelectorAll<HTMLImageElement>('.loupe-stage__image')]
			.filter((image) => image.complete && image.naturalWidth > 0)
			.map((image) => [image, image.src]))
		const changed = new Set<Element>()
		new MutationObserver((records) => records.forEach(({ target }) => changed.add(target as Element)))
			.observe(document.body, { subtree: true, attributeFilter: ['src'] })
		;(window as unknown as { shown: Promise<Paged> }).shown = new Promise((resolve) => {
			document.addEventListener('keydown', () => {
				const start = performance.now()
				const check = () => {
					const image = document.querySelector<HTMLImageElement>(`img[alt="${alt}"]`)
					if (image?.complete && image.src.includes('size=4096')) {
						const shownAsLoaded = loaded.get(image) === image.src && !changed.has(image)
						requestAnimationFrame(() => resolve({ elapsedMs: performance.now() - start, shownAsLoaded }))
					} else {
						requestAnimationFrame(check)
					}
				}
				requestAnimationFrame(check)
			}, { capture: true, once: true })
		})
	}, alt)
}

// spec: LOUPE-001.12
test('shows a prefetched 24 MP neighbour without a request when paging', async ({ page }) => {
	// Rendering three 24 MP previews outlasts the default 30 s on a busy host; the 60 s polls below bound each wait.
	test.slow()
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Budget ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const measured = (await budgetPhotos(page, PHOTO_COUNT)).map(({ jpeg }) => jpeg)
	for (const [index, photo] of measured.entries()) {
		await upload(page, `${folder}/IMG_000${index + 1}.jpg`, photo)
	}

	await cullFolder(page, folder)
	const gridLoaded = new Set<string>()
	page.on('requestfinished', (request) => {
		const url = request.url()
		if (url.includes('/api/v1/image?') && !url.includes('size=4096')) {
			gridLoaded.add(new URL(url).searchParams.get('fileId') ?? url)
		}
	})
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	// A loupe tier is shown only once decoded, which ends after its request; until then paging shows and fetches the grid tier.
	await expect(loupe.locator('.loupe-stage')).toHaveAttribute('data-decoded', String(PHOTO_COUNT), { timeout: 60_000 })
	// A grid tile still loading is no request of the paging, so every grid tier has arrived too.
	await expect.poll(() => gridLoaded.size, { timeout: 60_000 }).toBe(PHOTO_COUNT)
	await expect(loupe.getByRole('img', { name: 'IMG_0001' })).toHaveAttribute('src', /size=4096/, { timeout: 60_000 })
	// The hidden neighbour slide has loaded its image too.
	await expect.poll(() => loupe.locator('.loupe-stage__image').evaluateAll((images: HTMLImageElement[]) => images
		.filter((image) => image.complete && image.naturalWidth > 0).length), { timeout: 60_000 }).toBe(SLIDES_AT_FIRST)

	const requests: string[] = []
	const network = await page.context().newCDPSession(page)
	await network.send('Network.enable')
	// A disk-cache hit also reaches Playwright's request event; only a network fetch counts.
	network.on('Network.responseReceived', ({ response }) => {
		if (response.url.includes('/api/v1/image?') && response.fromDiskCache !== true && response.fromPrefetchCache !== true) {
			requests.push(response.url)
		}
	})
	await startTiming(page, 'IMG_0002')
	await page.keyboard.press('ArrowRight')
	const { elapsedMs: elapsed, shownAsLoaded } = await page.evaluate(() => (window as unknown as { shown: Promise<Paged> }).shown)

	expect(requests).toEqual([])
	// The neighbour slide held the decoded loupe tier before the press, so paging only moves it into view.
	expect(shownAsLoaded, 'the loupe loaded IMG_0002 after the key press').toBe(true)
	const megabytes = measured.map((photo) => (photo.length / 1e6).toFixed(1)).join(', ')
	const result = `${elapsed.toFixed(1)} ms (budget < ${PLAN_BUDGET_MS.prefetchedLoupe} ms) with JPEGs of ${megabytes} MB`
	test.info().annotations.push({ type: 'Prefetched next loupe image', description: result })
	process.stdout.write(`Prefetched next loupe image: ${result}\n`)
})
