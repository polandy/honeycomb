// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'
import { answerLookalikes } from './loupe-open.ts'
import { SEARCH_ENDPOINT } from './search.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'
import { switchView } from './view-switch.ts'

/** A sidecar with an edit honeycomb shows and one it does not, so the photo carries both edit chips. */
const SIDECAR = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/">
   <crs:HasSettings>True</crs:HasSettings>
   <crs:Exposure2012>+0.50</crs:Exposure2012>
   <crs:ToneCurvePV2012><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>128, 140</rdf:li><rdf:li>255, 255</rdf:li></rdf:Seq></crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>`
export const ROOT = 'Photos'
export const FOLDER = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
/** The last of the folder's photos, a RAW+JPEG pair of a series of three. */
export const PHOTO = 'IMG_0003'
/** The photos listed before the uploaded ones, a minute apart, so the place and the flag counts have four digits. */
const LISTED = 1497
/** How many of the listed photos are flagged; the others are undecided. */
interface ListedFlags {
	rejected: number
	picked: number
}
const LISTED_FLAGS: ListedFlags = { rejected: 300, picked: 1197 }
export const PICKED = '1,197'
const FIRST_ID = 9_000_000
const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
export const LOOKUPS = '**/apps/honeycomb/api/v1/photos/*/lookalikes*'
const IMAGES = '**/api/v1/image?*'
/** Rounding of a fractional box, in pixels. */
const ROUNDING = 0.5
export const PHONE_MAX = 520
export const SECOND_LINE = 'the last button is on a second line'

/** The signed-in user of the running test. */
let user = { username: '', password: '' }

/** Gives each test of the spec its own user with a folder of three pairs, and opens the app. */
export function withHeaderPhotos(): void {
	test.use({ storageState: { cookies: [], origins: [] } })
	withoutSampleFiles()
	test.beforeEach(async ({ page }) => {
		user = { username: `header-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
		await addUser(user)
		await logIn(page, user, '/index.php/apps/honeycomb/')
		await resetViewState(page, true, { gesture_guide_seen: true })
		await createFolder(page, ROOT, user.username)
		await createFolder(page, `${ROOT}/${FOLDER}`, user.username)
		for (const second of [1, 2, 3]) {
			await upload(page, `${ROOT}/${FOLDER}/IMG_000${second}.jpg`, withCaptureTime(JPEG, `2026:07:18 10:00:0${second}`), user.username)
			await upload(page, `${ROOT}/${FOLDER}/IMG_000${second}.CR3`, RAW, user.username)
		}
		await putSettings(page, { libraryRoots: [`/${ROOT}`] })
		await answerLookalikes(page)
	})
	test.afterEach(async ({ page }) => {
		await deleteUser(user.username, page)
	})
}

/** The name of the running test's user. */
export const headerUser = (): string => user.username

/** Lists `LISTED` more photos before the uploaded ones, in the folder and in a search. */
async function listMany(page: Page, { rejected, picked }: ListedFlags): Promise<void> {
	const flagAt = (at: number) => (at < rejected ? 'rejected' : at < rejected + picked ? 'picked' : null)
	await page.route(IMAGES, (route) => route.fulfill({ body: JPEG, contentType: 'image/jpeg' }))
	await page.route(ENTRIES, async (route) => {
		const body = await (await route.fetch()).json() as { entries: { path: string, captureTime: number }[] }
		const first = body.entries.find((entry) => entry.path.endsWith('/IMG_0001.jpg'))
		if (first === undefined) {
			throw new Error('The listing lacks the uploaded photos')
		}
		const more = Array.from({ length: LISTED }, (_, at) => ({ ...first, fileId: FIRST_ID + at, path: first.path.replace('IMG_0001', `IMG_0000_${at}`), captureTime: first.captureTime - (LISTED - at + 1) * 60, visualHash: null, flag: flagAt(at), keepRaw: false, flagUpdated: flagAt(at) === null ? null : first.captureTime }))
		await route.fulfill({ json: { ...body, entries: [...more, ...body.entries] } })
	})
	await page.route(`**${SEARCH_ENDPOINT}?**`, async (route) => {
		const body = await (await route.fetch()).json() as { matches: { name: string, files: { fileId: number, name: string }[] }[] }
		const first = body.matches[0]!
		const more = Array.from({ length: LISTED }, (_, at) => ({ ...first, name: `IMG_0000_${at}`, files: [{ ...first.files.find((file) => file.name.endsWith('.jpg'))!, fileId: FIRST_ID + at, name: `IMG_0000_${at}.jpg` }] }))
		await route.fulfill({ json: { ...body, matches: [...more, ...body.matches] } })
	})
}

/** Waits for two rendering steps, so the size observers have reported; not by `requestAnimationFrame`, which an installed page clock fakes. */
async function rendered(part: Locator): Promise<void> {
	await part.evaluate(async (element) => {
		for (let step = 0; step < 2; step++) {
			await new Promise<void>((done) => {
				const observer = new ResizeObserver(() => {
					observer.disconnect()
					// A task of its own, so the next observer is not served by the same step.
					const after = new MessageChannel()
					after.port1.onmessage = () => done()
					after.port2.postMessage(null)
				})
				observer.observe(element)
			})
		}
	})
}

/** What of the title row is cut, covered, outside the row or on a second line; empty when every part is whole. */
export async function faults(loupe: Locator): Promise<string[]> {
	const header = loupe.locator('header.loupe-title-row')
	await rendered(header)
	return header.evaluate((row, [rounding, secondLine]) => {
		const found: string[] = []
		const nameOf = (element: Element) => element.getAttribute('aria-label') ?? (element.textContent.trim() || element.className.toString())
		const shown = (element: Element) => element.getBoundingClientRect().width > 0
		const inside = (box: DOMRect, outer: DOMRect) => box.left >= outer.left - rounding && box.right <= outer.right + rounding && box.top >= outer.top - rounding && box.bottom <= outer.bottom + rounding
		const parts = [...row.querySelectorAll('button, .loupe-context__state, .loupe-context__tail, .edit-chip, .loupe-title-row__embedded, .loupe-title-row__name, .loupe-title-row__kind, .loupe-title-row__place')].filter(shown)
		for (const part of parts) {
			const box = part.getBoundingClientRect()
			for (let outer = part.parentElement; outer !== null && row.contains(outer); outer = outer.parentElement) {
				if (getComputedStyle(outer).display !== 'contents' && !inside(box, outer.getBoundingClientRect())) {
					found.push(`${nameOf(part)} is cut by ${outer.className}`)
				}
			}
			for (const other of parts.slice(parts.indexOf(part) + 1).filter((candidate) => !part.contains(candidate))) {
				const next = other.getBoundingClientRect()
				if (Math.min(box.right, next.right) - Math.max(box.left, next.left) > rounding && Math.min(box.bottom, next.bottom) - Math.max(box.top, next.top) > rounding) {
					found.push(`${nameOf(part)} overlaps ${nameOf(other)}`)
				}
			}
		}
		if (row.querySelector('nav.loupe-context:not([data-fitted])') !== null) {
			found.push('the path is not fitted yet')
		}
		const [first, last] = [row.firstElementChild!, row.lastElementChild!].map((element) => element.getBoundingClientRect())
		if (Math.abs(first!.top - last!.top) > rounding) {
			found.push(secondLine)
		}
		const panel = row.closest('.photo-loupe')!.querySelector('.loupe-info')?.getBoundingClientRect()
		const own = row.getBoundingClientRect()
		if (panel !== undefined && panel.top < own.bottom - rounding && panel.left < own.right - rounding) {
			found.push('the row covers the info panel')
		}
		if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
			found.push('the page scrolls sideways')
		}
		return found
	}, [ROUNDING, SECOND_LINE] as const)
}

/** Searches the photos, by the field a phone has behind its magnifier. */
async function searchPhotos(page: Page): Promise<void> {
	const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
	if (!await field.isVisible()) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	await field.fill('img')
	await field.press('Enter')
	await expect(page.getByRole('heading', { name: 'Photos (1,500)' })).toBeVisible()
}

/** Opens or closes the info panel by key: the loupe fades its idle controls, which then take no click (LOUPE-001.11). */
export async function setInfo(loupe: Locator, open: boolean): Promise<void> {
	const info = loupe.getByRole('button', { name: 'Toggle info panel' })
	if (await info.getAttribute('aria-pressed') !== String(open)) {
		await info.press('Enter')
	}
	await expect(info).toHaveAttribute('aria-pressed', String(open))
}

/** The place of each button after the name and the path. */
export function buttonPlaces(row: Locator): Promise<string[]> {
	return row.locator(':scope > :not(.loupe-title-row__source)').evaluateAll((parts) => parts
		.flatMap((part) => [...(part.matches('button') ? [part] : part.querySelectorAll('button'))])
		.map((button) => ({ button, box: button.getBoundingClientRect() }))
		.filter(({ box }) => box.width > 0)
		.map(({ button, box }) => `${button.getAttribute('aria-label') ?? button.textContent.trim()} ${[box.x, box.y, box.width, box.height].map(Math.round).join(' ')}`))
}

/** Waits until the navigation has slid out and the grid took its room: the new layout replaces a tile focused before, and the focus goes with it. */
async function navigationClosed(page: Page): Promise<void> {
	await expect(page.locator('.app-navigation-toggle')).toHaveAttribute('aria-expanded', 'false')
	const navigation = page.locator('.app-navigation')
	await navigation.evaluate(async (element) => {
		await Promise.all(element.getAnimations().map((slide) => slide.finished))
	})
	await rendered(navigation)
}

/** Opens the last of the 1,500 photos in a view, with both edit chips in *Cull*. */
export async function openLast(page: Page, view: 'Browse' | 'Cull' | 'Results', touch = false, flags = LISTED_FLAGS): Promise<Locator> {
	if (view === 'Cull') {
		for (const sidecar of ['IMG_0003.jpg.xmp', 'IMG_0003.xmp']) {
			await upload(page, `${ROOT}/${FOLDER}/${sidecar}`, Buffer.from(SIDECAR), user.username)
		}
	}
	await listMany(page, flags)
	await page.goto('/index.php/apps/honeycomb/')
	await appSettled(page)
	// Browse opens the folder the cull then takes over.
	await switchView(page, 'Browse')
	await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Browse')
	await expect(page.getByRole('gridcell').first()).toBeVisible()
	if (view === 'Cull') {
		await switchView(page, view)
		await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Cull')
		await expect(page.getByRole('gridcell').first()).toBeVisible()
	}
	const toggle = page.locator('.app-navigation-toggle')
	if (touch && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
		await navigationClosed(page)
	}
	if (view === 'Results') {
		await searchPhotos(page)
	}
	await page.getByRole('gridcell').first().focus()
	await page.keyboard.press('End')
	// By key: the focus opens a tooltip, which can lie over the photo and close under a click.
	const photo = page.getByRole('gridcell', { name: new RegExp(`^${PHOTO}`) })
	await expect(photo).toBeFocused()
	await photo.press('Enter')
	return page.getByRole('dialog', { name: 'Loupe' })
}
