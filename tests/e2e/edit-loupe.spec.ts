// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, request, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { BAR_SETTINGS, closeByEscape, cullFolder, E2E_SETTINGS, putSettings, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { deleteUser, occ, PORT, withoutSampleFiles } from './server.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

const PHONE = { width: 360, height: 740 }
const PIXEL = { width: 427, height: 900 }
const TABLET = { width: 744, height: 1133 }
const DESKTOP = { width: 1440, height: 900 }
/** The sizes every touched screen is held against, from the smallest phone to the desktop. */
const SIZES = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, PIXEL, TABLET, { width: 1194, height: 834 }, DESKTOP]
/** The least a channel of the probe pixel changes for one stop of exposure. */
const VISIBLE_CHANGE = 20
/** The loupe's dark stage, which a neutral button keeps while it has the focus. */
const STAGE_COLOUR = 'rgb(26, 26, 26)'
const SIDECAR_WRITE = '**/apps/honeycomb/api/v1/sidecars**'
/** The one element that scrolls sideways inside Edit: the sheet's tabs, on a phone narrower than all of them. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .loupe-filmstrip__strip'

const ONE_STOP_BRIGHTER = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" crs:Exposure2012="+1.00"/></rdf:RDF></x:xmpmeta>')
/** A sidecar with a rating and no edit. */
const RATED = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="3"/></rdf:RDF></x:xmpmeta>')

test.use({ launchOptions: SOFTWARE_WEBGL })
withoutSampleFiles()

/** Culls a new folder of two equal photos, the first with `sidecar` if given, and opens the loupe on the first. */
async function openTwo(page: Page, sidecar?: Buffer): Promise<{ loupe: Locator, folder: string }> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Edit ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	if (sidecar !== undefined) {
		await upload(page, `${folder}/IMG_0001.jpg.xmp`, sidecar)
	}
	return { loupe: await openFirst(page, folder), folder }
}

/** Opens the loupe on the folder's first photo. */
async function openFirst(page: Page, folder: string, isGuided = true): Promise<Locator> {
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	if (isGuided) {
		const saved = viewStateSaved(page)
		await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
		await saved
	}
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001' })).toBeVisible()
	return loupe
}

/** Waits until the edit screen draws nothing, loads nothing and saves nothing. */
async function settled(page: Page): Promise<Locator> {
	const screen = page.locator('.edit-screen')
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await expect(screen.getByRole('slider').first()).not.toHaveAttribute('aria-disabled', 'true')
	return screen
}

/** Opens Edit on the shown photo and takes the mouse off the slider that now lies under it, whose tooltip would cover the tabs. */
async function openEdit(page: Page, loupe: Locator): Promise<Locator> {
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = await settled(page)
	await screen.locator('.edit-stage').hover()
	return screen
}

/** Drags a slider a quarter of its row to the right. */
async function drag(page: Page, screen: Locator, name: string) {
	const box = (await screen.getByRole('slider', { name }).boundingBox())!
	const y = box.y + box.height / 2
	await page.mouse.move(box.x + box.width / 2, y)
	await page.mouse.down()
	await page.mouse.move(box.x + box.width * 0.6, y, { steps: 4 })
	await page.mouse.move(box.x + box.width * 0.75, y, { steps: 4 })
	await page.mouse.up()
	await settled(page)
}

/** The colour the page shows in the middle of the element. */
async function probe(page: Page, element: Locator): Promise<number[]> {
	// An <img> has its box before its pixels, so the dark stage would be read.
	// Negated, as a canvas has neither property.
	await expect(element).not.toHaveJSProperty('complete', false)
	await expect(element).not.toHaveJSProperty('naturalWidth', 0)
	const box = (await element.boundingBox())!
	const png = await page.screenshot({ clip: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), width: 1, height: 1 } })
	return page.evaluate(async (base64) => {
		const image = new Image()
		image.src = `data:image/png;base64,${base64}`
		await image.decode()
		const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
		context.drawImage(image, 0, 0)
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
	}, png.toString('base64'))
}

/** The text of the photo's sidecar, null without one. */
async function sidecarText(page: Page, folder: string): Promise<string | null> {
	const sidecar = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })
	return sidecar.status() === 404 ? null : sidecar.text()
}

/** The `crs:` settings of the photo's sidecar by name, null without a sidecar. */
async function savedSettings(page: Page, folder: string): Promise<Record<string, string> | null> {
	const text = await sidecarText(page, folder)
	return text === null ? null : Object.fromEntries([...text.matchAll(/(?<!\/)crs:(\w+)(?:="|>)([^"<]*)/g)].map(([, name, value]) => [name, value]))
}

const shownPhoto = (loupe: Locator) => loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001' })
const largestChange = (from: number[], to: number[]) => Math.max(...from.map((level, at) => Math.abs(level - to[at]!)))

/** The elements that reach past the viewport's right edge, those inside a named scroller aside. */
function pastTheEdge(page: Page) {
	return page.evaluate((scrollers) => [...document.querySelectorAll('.edit-screen *, .photo-loupe *')]
		.filter((element) => element.closest(scrollers) === null && getComputedStyle(element).visibility !== 'hidden' && element.getBoundingClientRect().width > 0 && !element.closest('.loupe-stage, .edit-stage, .hidden-visually'))
		.filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
		.map((element) => element.className.toString()), SCROLLS_SIDEWAYS)
}
const scrollsSideways = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > document.scrollingElement!.clientWidth)

/** Raises the exposure in Edit, saves with *Done* and reads the colour the loupe then shows. */
async function saveBrighter(page: Page, loupe: Locator): Promise<number[]> {
	const screen = await openEdit(page, loupe)
	await drag(page, screen, 'Exposure')
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await expect(page.getByText('Edit saved')).toBeVisible()
	await expect(loupe.locator('canvas[data-painted=true]').first()).toBeVisible()
	await writesSettled(page)
	return probe(page, shownPhoto(loupe))
}

// spec: EDIT-004.1, EDIT-004.9
test('an exposure drag is saved by Done and shows in the loupe', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const original = await probe(page, shownPhoto(loupe))

	const edited = await saveBrighter(page, loupe)

	expect(largestChange(original, edited)).toBeGreaterThan(VISIBLE_CHANGE)
	expect(Number((await savedSettings(page, folder))?.Exposure2012)).toBeGreaterThan(0)
})

// spec: EDIT-004.9
test('an edit in the sidecar shows in the loupe when the folder is opened', async ({ page }) => {
	const { loupe } = await openTwo(page, ONE_STOP_BRIGHTER)
	await expect(loupe.locator('canvas[data-painted=true]').first()).toBeVisible()
	const edited = await probe(page, shownPhoto(loupe))

	await page.keyboard.press('ArrowRight')
	const neighbour = loupe.locator('.loupe-stage img[alt="IMG_0002"]')
	await expect(neighbour).toHaveJSProperty('complete', true)
	await expect(neighbour).not.toHaveJSProperty('naturalWidth', 0)

	const unedited = await probe(page, neighbour)
	expect(Math.max(...edited.map((level, at) => level - unedited[at]!))).toBeGreaterThan(VISIBLE_CHANGE)
})

// spec: EDIT-004.13
test('Ctrl+Z takes a saved edit back', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const original = await probe(page, shownPhoto(loupe))
	await saveBrighter(page, loupe)

	await page.keyboard.press('Control+z')

	await expect(loupe.locator('.loupe-stage img[alt="IMG_0001"]')).toBeVisible()
	await writesSettled(page)
	expect(await probe(page, shownPhoto(loupe))).toEqual(original)
	expect((await savedSettings(page, folder))?.Exposure2012).toBeUndefined()
})

// spec: EDIT-004.13
test('Ctrl+Z gives the sidecar its bytes back and Ctrl+Shift+Z the edit', async ({ page }) => {
	const { loupe, folder } = await openTwo(page, RATED)
	const screen = await openEdit(page, loupe)
	await drag(page, screen, 'Exposure')
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await writesSettled(page)
	const saved = await sidecarText(page, folder)
	expect(saved).toContain('crs:ProcessVersion')

	await page.keyboard.press('Control+z')
	await expect(loupe.locator('.loupe-stage img[alt="IMG_0001"]')).toBeVisible()
	await writesSettled(page)
	expect(await sidecarText(page, folder)).toBe(RATED.toString())

	await page.keyboard.press('Control+Shift+z')
	await expect(loupe.locator('canvas[data-painted=true]').first()).toBeVisible()
	await writesSettled(page)
	expect(await sidecarText(page, folder)).toBe(saved)
})

// spec: EDIT-004.13
test('Ctrl+Shift+Z brings a saved edit again after Ctrl+Z', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const edited = await saveBrighter(page, loupe)
	await page.keyboard.press('Control+z')
	await expect(loupe.locator('.loupe-stage img[alt="IMG_0001"]')).toBeVisible()
	await writesSettled(page)

	await page.keyboard.press('Control+Shift+z')

	await expect(loupe.locator('canvas[data-painted=true]').first()).toBeVisible()
	await writesSettled(page)
	expect(largestChange(await probe(page, shownPhoto(loupe)), edited)).toBeLessThanOrEqual(1)
	expect(Number((await savedSettings(page, folder))?.Exposure2012)).toBeGreaterThan(0)
})

// spec: EDIT-004.10
test('Cancel writes nothing and gives the loupe back as it was', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const screen = await openEdit(page, loupe)

	await drag(page, screen, 'Exposure')
	await screen.getByRole('button', { name: 'Cancel' }).click()

	await expect(screen).toBeHidden()
	const edit = loupe.getByRole('button', { name: 'Edit', exact: true })
	await expect(edit).toBeFocused()
	await expect(edit).toHaveCSS('background-color', STAGE_COLOUR)
	expect(await savedSettings(page, folder)).toBeNull()
})

// spec: EDIT-004.11
test('an arrow key saves the edit and shows the next photo in Edit with its own settings', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const screen = await openEdit(page, loupe)
	await drag(page, screen, 'Exposure')

	await screen.getByRole('button', { name: 'Done' }).focus()
	await page.keyboard.press('ArrowRight')

	await expect(screen.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await settled(page)
	await expect(screen.getByRole('slider', { name: 'Exposure' })).toHaveAttribute('aria-valuetext', '0')
	expect(Number((await savedSettings(page, folder))?.Exposure2012)).toBeGreaterThan(0)
})

// spec: EDIT-004.12
test('a save the server refuses keeps Edit open with the change, and Done tries again', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	const screen = await openEdit(page, loupe)
	await drag(page, screen, 'Exposure')
	const value = await screen.getByRole('slider', { name: 'Exposure' }).getAttribute('aria-valuetext')
	await page.route(SIDECAR_WRITE, (route) => (route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 500, json: {} })))

	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(page.getByText(/^Could not save the edit/)).toBeVisible()
	await settled(page)
	await expect(screen.getByRole('slider', { name: 'Exposure' })).toHaveAttribute('aria-valuetext', value!)
	expect(await savedSettings(page, folder)).toBeNull()

	await page.unroute(SIDECAR_WRITE)
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	expect(Number((await savedSettings(page, folder))?.Exposure2012)).toBeGreaterThan(0)
})

// spec: EDIT-004.2
test('a photo the user may not change has no Edit, and Shift+E does nothing', async ({ page }) => {
	const sharer = { username: `sharer-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', sharer.username], { OC_PASS: sharer.password })
	const api = await request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, httpCredentials: sharer, extraHTTPHeaders: { 'OCS-APIRequest': 'true' } })
	const shared = `Locked ${randomUUID().slice(0, 8)}`
	const dav = `/remote.php/dav/files/${sharer.username}/${shared}`
	expect((await api.fetch(dav, { method: 'MKCOL' })).status()).toBe(201)
	expect((await api.put(`${dav}/IMG_0001.jpg`, { data: JPEG })).status()).toBeLessThan(300)
	const share = await api.post('/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json', { data: { path: `/${shared}`, shareWith: ADMIN.username, shareType: 0, permissions: 1 } })
	expect(share.status(), await share.text()).toBe(200)

	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const loupe = await openFirst(page, shared)
	await expect(loupe.getByText('Read only').first()).toBeVisible()
	await page.keyboard.press('Shift+E')

	await expect(loupe.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)
	await expect(page.locator('.edit-screen')).toHaveCount(0)
	await api.dispose()
	await deleteUser(sharer.username, page)
})

for (const viewport of SIZES) {
	test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
		const isWide = viewport.width >= 900
		test.use({ viewport, hasTouch: viewport.width < DESKTOP.width })

		// spec: EDIT-004.1, EDIT-004.3
		test(`shows the ${isWide ? 'side panel' : 'sheet'}, keeps the photo still when the group changes and never scrolls sideways`, async ({ page }) => {
			const { loupe } = await openTwo(page)
			expect(await scrollsSideways(page)).toBe(false)
			expect(await pastTheEdge(page)).toEqual([])
			expect((await loupe.getByRole('button', { name: 'Edit', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(viewport.width < DESKTOP.width ? 44 : 34)
			const [unflag, edit] = [(await loupe.getByRole('button', { name: 'Unflag', exact: true }).first().boundingBox())!, (await loupe.getByRole('button', { name: 'Edit', exact: true }).boundingBox())!]
			expect([edit.y, edit.height]).toEqual([unflag.y, unflag.height])
			expect(edit.x).toBeGreaterThanOrEqual(unflag.x + unflag.width)
			expect(await loupe.locator('.flag-buttons--large button').evaluateAll((buttons) => buttons.filter((button) => button.scrollWidth > button.clientWidth).map((button) => button.getAttribute('aria-label')))).toEqual([])
			await expect(loupe.locator('.edit-button__label')).toBeVisible({ visible: viewport.width >= 400 })
			const screen = await openEdit(page, loupe)
			expect(await scrollsSideways(page)).toBe(false)
			expect(await pastTheEdge(page)).toEqual([])

			const photo = screen.getByRole('img', { name: 'IMG_0001' })
			const before = await photo.boundingBox()
			await expect(screen.locator('.edit-panel--panel')).toHaveCount(isWide ? 1 : 0)
			await expect(screen.locator('.edit-panel--sheet')).toHaveCount(isWide ? 0 : 1)
			if (isWide) {
				await screen.getByRole('button', { name: /^Effects/ }).click()
				await expect(screen.getByRole('slider', { name: 'Clarity' })).toBeVisible()
			} else {
				await screen.getByRole('tab', { name: /^Effects/ }).click()
				await expect(screen.getByRole('tab', { name: /^Effects/ })).toHaveAttribute('aria-selected', 'true')
				await expect(screen.getByRole('slider', { name: 'Clarity' })).toBeVisible()
			}
			expect(await photo.boundingBox()).toEqual(before)

			const title = await screen.locator('.edit-title-row button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x))
			await screen.getByRole('button', { name: 'Auto', exact: true }).click()
			await settled(page)
			expect(await screen.locator('.edit-title-row button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x))).toEqual(title)
			expect(await photo.boundingBox()).toEqual(before)
			if (viewport.width < DESKTOP.width) {
				expect(await touchTargetFaults(screen)).toEqual([])
			}
		})
	})
}

test.describe('the menu of Edit on a phone', () => {
	test.use({ viewport: PIXEL })

	// spec: EDIT-004.21
	test('says over the menu why Reset edit cannot run while a save does', async ({ page }) => {
		const { loupe } = await openTwo(page)
		const screen = await openEdit(page, loupe)
		await drag(page, screen, 'Exposure')
		let answer = () => {}
		const held = new Promise<void>((resolve) => (answer = resolve))
		await page.route(SIDECAR_WRITE, async (route) => {
			await held
			await route.continue()
		})
		await screen.getByRole('button', { name: 'Done' }).click()
		await screen.getByRole('button', { name: 'More' }).click()
		const reset = page.getByRole('menuitem', { name: 'Reset edit' })
		await expect(reset).toHaveAttribute('aria-disabled', 'true')
		await reset.hover()

		const tooltip = page.getByRole('tooltip')
		await expect(tooltip).toHaveText('Saving…')
		// The bubble takes no pointer, so it is made to for the hit test.
		expect(await tooltip.evaluate((bubble) => {
			(bubble as HTMLElement).style.pointerEvents = 'auto'
			const { left, top, width, height } = bubble.getBoundingClientRect()
			return bubble.contains(document.elementFromPoint(left + width / 2, top + height / 2))
		})).toBe(true)
		answer()
		await expect(screen).toHaveCount(0)
	})
})

test.describe('the reject-first layout on a phone', () => {
	test.use({ viewport: PIXEL, hasTouch: true })
	test.beforeEach(async ({ page }) => {
		await page.goto('/index.php/apps/honeycomb/')
		await putSettings(page, BAR_SETTINGS)
	})
	test.afterEach(async ({ page }) => {
		await putSettings(page, E2E_SETTINGS)
	})

	// spec: EDIT-004.1
	test('has Edit first in the ⋮ menu and none in its bar', async ({ page }) => {
		const { loupe } = await openTwo(page)
		await expect(loupe.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)

		await loupe.getByRole('button', { name: 'More' }).click()
		await expect(page.getByRole('menuitem').first()).toHaveText('Edit')
		await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()

		await settled(page)
	})
})

// spec: EDIT-003.1, EDIT-004.17, EDIT-004.21
test('Auto moves the sliders as one step, and What is saved lists the lines of the edit', async ({ page }) => {
	const { loupe } = await openTwo(page)
	const screen = await openEdit(page, loupe)
	await screen.getByRole('button', { name: 'What is saved' }).click()
	const dialog = page.getByRole('dialog', { name: 'What is saved' })
	await expect(dialog).toContainText('Nothing: this photo has no edit.')
	await dialog.getByRole('button', { name: 'Close' }).last().click()
	await expect(dialog).toBeHidden()

	await screen.getByRole('button', { name: 'Auto', exact: true }).hover()
	await expect(page.getByRole('tooltip')).toHaveText(/^Set the Light and Colour sliders automatically\s*A$/)
	await screen.getByRole('button', { name: 'Auto', exact: true }).click()
	await expect(page.getByText('Auto set the Light and Colour sliders')).toBeVisible()
	await settled(page)
	await screen.getByRole('button', { name: 'What is saved' }).click()
	await expect(dialog.getByRole('listitem').filter({ hasText: 'crs:Contrast2012=' })).toHaveCount(1)
	await closeByEscape(page, dialog)
	await expect(screen).toBeVisible()

	await screen.getByRole('button', { name: 'Undo', exact: true }).first().click()
	await settled(page)
	await expect(screen.getByRole('button', { name: 'Undo', exact: true }).first()).toHaveAttribute('aria-disabled', 'true')
})
