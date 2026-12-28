// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, request, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible } from './a11y.ts'
import { ADMIN } from './admin.ts'
import { appSettled, cullFolder, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, RAW, upload } from './files.ts'
import { pressBarAction } from './selection-bar.ts'
import { deleteUser, occ, PORT, withoutSampleFiles } from './server.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1440, height: 900 }
/** The sizes every touched screen is held against, from the smallest phone to the desktop. */
const SIZES = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, DESKTOP]
/** From here on the dialog stands in the middle instead of at the bottom, and Edit has its rail. */
const DIALOG_FROM = 600
const RAIL_FROM = 900
const ROW_PX = 48
/** What scrolls sideways: the tabs of Edit's sheet, wider than a phone, and the filmstrip. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .loupe-filmstrip__strip'
const EDITED = 'crs:Exposure2012="+1.00" crs:Contrast2012="+20" crs:Saturation="+40"'
/** A target's own look: the middle 400 × 400 pixels and a saturation. */
const OWN_LOOK = 'crs:Saturation="-30" crs:HasCrop="True" crs:CropLeft="0.166667" crs:CropRight="0.833333" crs:CropTop="0" crs:CropBottom="1" crs:CropAngle="0"'

test.use({ launchOptions: SOFTWARE_WEBGL })
withoutSampleFiles()

const sidecar = (properties: string) => Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" ${properties}/></rdf:RDF></x:xmpmeta>`)

/** A new user's view state with the guide seen, and without the settings another test chose to copy. */
async function resetChoices(page: Page) {
	await resetViewState(page)
	const answer = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { headers: await apiHeaders(page), data: { viewState: { edit_copy_selection: null, gesture_guide_seen: true } } })
	expect(answer.status(), await answer.text()).toBe(200)
}

/** A new folder with the files, culled; its name comes back. */
async function cull(page: Page, files: Readonly<Record<string, Buffer>>): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetChoices(page)
	const folder = `Paste ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [name, content] of Object.entries(files)) {
		await upload(page, `${folder}/${name}`, content)
	}
	await cullFolder(page, folder)
	return folder
}

const title = (loupe: Locator, name: string) => loupe.locator('.loupe-title-row').getByText(name).first()

/** Opens the loupe on a photo. */
async function openLoupe(page: Page, name: string): Promise<Locator> {
	await page.getByRole('gridcell', { name: new RegExp(`^${name}, `) }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(title(loupe, name)).toBeVisible()
	return loupe
}

const settled = (page: Page) => expect(page.locator('.edit-screen')).toHaveAttribute('data-settled', 'true')
const dialogOf = (page: Page) => page.locator('.copy-settings[role=dialog]')
const row = (dialog: Locator, name: string) => dialog.getByRole('checkbox', { name: new RegExp(`^${name}`) })
const confirm = (dialog: Locator) => dialog.getByRole('button', { name: 'Copy the checked settings' })

/** Opens the shown ⋮ menu by key: the loupe hides its idle title row from a pointer that has not moved. */
const openMore = (scope: Locator) => scope.getByRole('button', { name: 'More', exact: true }).press('Enter')

/** Chooses an entry of the shown ⋮ menu. */
async function chooseMore(page: Page, scope: Locator, name: string) {
	await openMore(scope)
	await page.getByRole('menuitem', { name, exact: true }).press('Enter')
}

/** The `crs:` settings of a sidecar by name, null without one. */
async function savedSettings(page: Page, path: string): Promise<Record<string, string> | null> {
	const answer = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${path}`, { headers: await apiHeaders(page) })
	return answer.status() === 404 ? null : Object.fromEntries([...(await answer.text()).matchAll(/(?<!\/)crs:(\w+)(?:="|>)([^"<]*)/g)].map(([, name, value]) => [name, value]))
}

/** Resolves once the writes of `count` sidecars have answered, however the job packs them, so a job is waited for on its own requests. */
function sidecarWrites(page: Page, count: number) {
	let left = count
	return page.waitForResponse((response) => {
		if (!response.url().endsWith('/api/v1/sidecars') || response.request().method() !== 'PUT' || !response.ok()) {
			return false
		}
		left -= (response.request().postDataJSON() as { sidecars: unknown[] }).sidecars.length
		return left <= 0
	})
}

/** Resolves once a paste has written its sidecars and then their cache rows, which the toast follows. */
function pasteStored(page: Page) {
	let written = false
	return page.waitForResponse((response) => {
		const call = `${response.request().method()} ${new URL(response.url()).pathname.split('/api/v1/')[1]}`
		written ||= call === 'PUT sidecars'
		return written && call === 'PUT xmp-cache'
	})
}

/** The elements that reach past the viewport, those inside a named scroller or behind the open dialog aside. */
function pastTheEdge(page: Page) {
	return page.evaluate((scrollers) => [...document.querySelectorAll('.edit-screen *, .photo-loupe *, .copy-settings *')]
		.filter((element) => element.closest(scrollers) === null && element.getBoundingClientRect().width > 0 && getComputedStyle(element).visibility !== 'hidden' && !element.closest('.loupe-stage, .edit-stage, .hidden-visually'))
		.filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
		.map((element) => element.className.toString()), SCROLLS_SIDEWAYS)
}
const scrollsSideways = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > document.scrollingElement!.clientWidth)

// spec: EDIT-006.1, EDIT-006.5, EDIT-006.8
test('copies only Light and pastes it onto a photo that keeps its own crop and saturation', async ({ page }) => {
	const folder = await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG, 'IMG_0002.jpg.xmp': sidecar(OWN_LOOK) })
	const loupe = await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	const dialog = dialogOf(page)
	await expect(row(dialog, 'Crop')).toBeFocused()
	await dialog.getByRole('combobox', { name: 'Select' }).selectOption('None')
	await row(dialog, 'Light').click()
	const saved = viewStateSaved(page)
	await page.keyboard.press('Enter')
	await saved
	await expect(dialog).toBeHidden()
	await expect(page.getByText('Copied 6 settings from IMG_0001')).toBeVisible()

	await page.keyboard.press('ArrowRight')
	await expect(title(loupe, 'IMG_0002')).toBeVisible()
	const stored = pasteStored(page)
	await page.keyboard.press('Shift+V')
	await stored
	await expect(page.getByText('Pasted 6 settings', { exact: true })).toBeVisible()
	await writesSettled(page)
	const pasted = (await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))!
	expect([pasted.Exposure2012, pasted.Contrast2012, pasted.Saturation, pasted.HasCrop].map((value) => value?.replace('+', ''))).toEqual(['1.00', '20', '-30', 'True'])
	expect(Number(pasted.CropLeft)).toBeCloseTo(1 / 6, 3)

	await page.locator('.undo-toast, .toastify').getByRole('button', { name: 'Undo' }).first().click()
	await writesSettled(page)
	const undone = (await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))!
	expect([Number(undone.Exposure2012 ?? 0), Number(undone.Saturation)]).toEqual([0, -30])
})

// spec: EDIT-006.10
test('Copy to next writes both sidecars of the next pair without a dialog and shows that pair', async ({ page }) => {
	const folder = await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG, 'IMG_0002.cr2': RAW, 'IMG_0002.jpg.xmp': sidecar(''), 'IMG_0002.cr2.xmp': sidecar('') })
	const loupe = await openLoupe(page, 'IMG_0001')
	const stored = pasteStored(page)
	await chooseMore(page, loupe, 'Copy to next')
	await stored

	await expect(page.getByText('Pasted 16 settings', { exact: true })).toBeVisible()
	await expect(title(loupe, 'IMG_0002')).toBeVisible()
	await expect(dialogOf(page)).toHaveCount(0)
	await writesSettled(page)
	for (const name of ['IMG_0002.jpg.xmp', 'IMG_0002.cr2.xmp']) {
		expect(Number((await savedSettings(page, `${folder}/${name}`))?.Exposure2012), name).toBe(1)
	}
	await openMore(loupe)
	await expect(page.getByRole('menuitem', { name: 'Copy to next' })).toHaveAttribute('aria-disabled', 'true')
	await expect(page.getByRole('menuitem', { name: 'Copy to next' })).toHaveAttribute('data-tip', 'This is the last photo')
})

test.describe('inside Edit on a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-006.10, EDIT-006.13
	test('Copy to next in the ⋮ menu saves this photo and opens the next one with its settings', async ({ page }) => {
		const folder = await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG })
		const loupe = await openLoupe(page, 'IMG_0001')
		await loupe.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
		await settled(page)
		const screen = page.locator('.edit-screen')
		await chooseMore(page, screen, 'Copy to next')

		await expect(page.getByRole('dialog', { name: 'Edit IMG_0002' })).toBeVisible()
		await settled(page)
		await expect(screen.getByRole('slider', { name: 'Exposure' })).toHaveAttribute('aria-valuetext', '+1.00')
		await expect(page.getByText('Pasted 16 settings', { exact: true })).toBeVisible()
		expect(Number((await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))?.Exposure2012)).toBe(1)
	})
})

// spec: EDIT-006.12
test('pastes onto three selected photos of which one is read only: 2 written, 1 skipped, and takes both back', async ({ page }) => {
	const sharer = { username: `sharer-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', sharer.username], { OC_PASS: sharer.password })
	const api = await request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, httpCredentials: { ...sharer, send: 'always' }, extraHTTPHeaders: { 'OCS-APIRequest': 'true' } })
	const shared = `Locked ${randomUUID().slice(0, 8)}`
	const dav = `/remote.php/dav/files/${sharer.username}/${shared}`
	expect((await api.fetch(dav, { method: 'MKCOL' })).status()).toBe(201)
	expect((await api.put(`${dav}/IMG_0003.jpg`, { data: JPEG })).status()).toBeLessThan(300)
	const share = await api.post('/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json', { data: { path: `/${shared}`, shareWith: ADMIN.username, shareType: 0, permissions: 1 } })
	expect(share.status(), await share.text()).toBe(200)

	await page.goto('/index.php/apps/honeycomb/')
	await resetChoices(page)
	const folder = `Paste ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, sidecar(EDITED))
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	// The share is moved into the folder, so one cull holds a photo that may not be written.
	const root = `/remote.php/dav/files/${ADMIN.username}`
	const moved = await page.request.fetch(`${root}/${encodeURIComponent(shared)}`, { method: 'MOVE', headers: await apiHeaders(page, { Destination: `http://localhost:${PORT}${root}/${encodeURIComponent(folder)}/${encodeURIComponent(shared)}` }) })
	expect(moved.status()).toBe(201)
	await cullFolder(page, folder, true)
	await expect(page.getByRole('gridcell', { name: /^IMG_0003, / })).toBeVisible()

	const loupe = await openLoupe(page, 'IMG_0001')
	await chooseMore(page, loupe, 'Copy settings')
	const saved = viewStateSaved(page)
	await confirm(dialogOf(page)).click()
	await saved
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await page.keyboard.press('Control+a')
	const written = sidecarWrites(page, 2)
	await pressBarAction(page, 'Paste settings')
	await written

	const strip = page.locator('.job-strip')
	await expect(strip).toContainText('Settings pasted')
	await expect(strip).toContainText('2 written, 1 skipped')
	await strip.click()
	const panel = page.getByRole('dialog', { name: 'Settings pasted' })
	await expect(panel).toContainText('Written: IMG_0001, IMG_0002. Skipped: IMG_0003 (read only).')
	expect(Number((await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))?.Exposure2012)).toBe(1)

	// The source photo gets no write back: its settings never changed.
	const takenBack = sidecarWrites(page, 1)
	await panel.getByRole('button', { name: 'Undo' }).click()
	await takenBack
	await expect(page.getByText('Took the paste back on 2 photos')).toBeVisible()
	await writesSettled(page)
	expect(Number((await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))?.Exposure2012 ?? 0)).toBe(0)
	await api.dispose()
	await deleteUser(sharer.username, page)
})

// spec: EDIT-006.12
test('Undo of the job keeps an edit made after the paste', async ({ page }) => {
	const folder = await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG, 'IMG_0002.jpg.xmp': sidecar(OWN_LOOK) })
	const loupe = await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	await confirm(dialogOf(page)).click()
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await page.keyboard.press('Control+a')
	const written = sidecarWrites(page, 2)
	await pressBarAction(page, 'Paste settings')
	await written
	const strip = page.locator('.job-strip')
	await expect(strip).toContainText('2 written')
	await page.keyboard.press('Escape')
	await expect(page.getByRole('gridcell', { selected: true })).toHaveCount(0)

	await openLoupe(page, 'IMG_0002')
	await page.keyboard.press('Shift+E')
	await settled(page)
	const screen = page.locator('.edit-screen')
	const slider = screen.getByRole('slider', { name: 'Exposure' })
	await expect(slider).toHaveAttribute('aria-valuetext', '+1.00')
	await slider.press('ArrowRight')
	await expect(slider).not.toHaveAttribute('aria-valuetext', '+1.00')
	const exposure = Number(await slider.getAttribute('aria-valuetext'))
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()

	await strip.click()
	await page.getByRole('dialog', { name: 'Settings pasted' }).getByRole('button', { name: 'Undo' }).click()
	const report = page.getByRole('dialog', { name: 'Took the paste back on 1 of 2 photos' })
	// Nothing is written here, so the job's report is its only end.
	await report.waitFor()
	await expect(report).toContainText('Taken back: IMG_0001. Skipped: IMG_0002 (edited since).')
	expect(Number((await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))?.Exposure2012)).toBeCloseTo(exposure, 2)
})

// spec: EDIT-006.12
test('Undo of the job leaves a photo whose sidecar another device saved after the paste and takes back the other photo', async ({ page }) => {
	const folder = await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG, 'IMG_0002.jpg.xmp': sidecar(OWN_LOOK), 'IMG_0003.jpg': JPEG, 'IMG_0003.jpg.xmp': sidecar(OWN_LOOK) })
	const loupe = await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	await confirm(dialogOf(page)).click()
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await page.keyboard.press('Control+a')
	const written = sidecarWrites(page, 3)
	await pressBarAction(page, 'Paste settings')
	await written
	const strip = page.locator('.job-strip')
	await expect(strip).toContainText('3 written')

	await upload(page, `${folder}/IMG_0002.jpg.xmp`, sidecar('crs:Exposure2012="+2.00"'))
	await strip.click()
	const takenBack = sidecarWrites(page, 1)
	await page.getByRole('dialog', { name: 'Settings pasted' }).getByRole('button', { name: 'Undo' }).click()
	await takenBack

	const report = page.getByRole('dialog', { name: 'Took the paste back on 2 of 3 photos' })
	await expect(report).toContainText('Taken back: IMG_0001, IMG_0003. Skipped: IMG_0002 (edited since).')
	expect((await savedSettings(page, `${folder}/IMG_0002.jpg.xmp`))?.Exposure2012).toBe('+2.00')
	const third = (await savedSettings(page, `${folder}/IMG_0003.jpg.xmp`))!
	expect([Number(third.Exposure2012 ?? 0), Number(third.Saturation), third.HasCrop]).toEqual([0, -30, 'True'])
	await expectAccessible(page, 'the report of an undone paste')
})

// spec: EDIT-006.1, LOUPE-003.12
test('the chosen settings are checked again after a reload', async ({ page }) => {
	const folder = await cull(page, { 'IMG_0001.jpg': JPEG })
	await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	const dialog = dialogOf(page)
	await row(dialog, 'Crop').click()
	await row(dialog, 'Effects').click()
	const saved = viewStateSaved(page)
	await confirm(dialog).click()
	await saved

	await cullFolder(page, folder)
	await appSettled(page)
	await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	await expect(row(dialog, 'Crop')).toHaveAttribute('aria-checked', 'true')
	await expect(row(dialog, 'Effects')).toHaveAttribute('aria-checked', 'false')
	await expect(row(dialog, 'Light')).toHaveAttribute('aria-checked', 'true')
})

// spec: EDIT-006.7
test('the keyboard stays in the dialog, walks row, chevron, row, and Esc gives the focus back', async ({ page }) => {
	await cull(page, { 'IMG_0001.jpg': JPEG })
	const loupe = await openLoupe(page, 'IMG_0001')
	await chooseMore(page, loupe, 'Copy settings')
	const dialog = dialogOf(page)
	await expect(row(dialog, 'Crop')).toBeFocused()
	await page.keyboard.press('Tab')
	await expect(dialog.getByRole('button', { name: 'Choose the settings of Crop' })).toBeFocused()
	await page.keyboard.press('Tab')
	await expect(row(dialog, 'Light')).toBeFocused()
	await page.keyboard.press('Space')
	await expect(row(dialog, 'Light')).toHaveAttribute('aria-checked', 'false')
	// The loupe's idle controls behind the dialog have faded, however fast the walk is (APP-002.4).
	await expect(loupe).toHaveClass(/photo-loupe--idle/)
	for (let step = 0; step < 14; step++) {
		await page.keyboard.press('Tab')
		expect(await dialog.evaluate((element) => element.contains(document.activeElement)), `Tab ${step}`).toBe(true)
	}
	await expect(row(dialog, 'Light')).toBeFocused()
	// The first Escape only hides the tooltip of the focused control (APP-002.5).
	await expect(page.getByRole('tooltip')).toHaveText('Light')
	await page.keyboard.press('Escape')
	await expect(page.getByRole('tooltip')).toBeHidden()
	await expect(dialog).toBeVisible()
	await page.keyboard.press('Escape')

	await expect(dialog).toBeHidden()
	await expect(loupe).toBeVisible()
	await expect(loupe.getByRole('button', { name: 'More', exact: true })).toBeFocused()
})

// spec: APP-002.4
test('the tooltip stays with a control that Tab scrolls into view, and hides when the user scrolls', async ({ page }) => {
	await page.setViewportSize({ width: DESKTOP.width, height: 360 })
	await cull(page, { 'IMG_0001.jpg': JPEG })
	await openLoupe(page, 'IMG_0001')
	await page.keyboard.press('Shift+C')
	const dialog = dialogOf(page)
	await expect(row(dialog, 'Crop')).toBeFocused()
	const scrolled = () => dialog.locator('.dialog__content').evaluate((element) => element.scrollTop)
	for (const name of ['Crop', 'Light', 'Colour', 'Effects']) {
		await expect(row(dialog, name)).toBeFocused()
		await page.keyboard.press('Tab')
		await expect(dialog.getByRole('button', { name: `Choose the settings of ${name}` })).toBeFocused()
		expect(await scrolled(), `${name} needs no scroll`).toBe(0)
		await page.keyboard.press('Tab')
	}
	const last = row(dialog, 'Detail')
	await expect(last).toBeFocused()
	// A frame sends its scroll events before its callbacks, so the second callback comes after them.
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
	expect(await scrolled()).toBeGreaterThan(0)

	const bubble = page.getByRole('tooltip')
	await expect(bubble).toHaveText('Detail')
	const gap = async () => {
		const [tip, control] = [(await bubble.boundingBox())!, (await last.boundingBox())!]
		return Math.max(control.y - tip.y - tip.height, tip.y - control.y - control.height, control.x - tip.x - tip.width, tip.x - control.x - control.width)
	}
	expect(await gap()).toBeGreaterThan(0)
	expect(await gap()).toBeLessThan(20)

	await last.hover()
	await page.mouse.wheel(0, -200)
	await expect(bubble).toBeHidden()
	await expect(last).toBeFocused()
})

for (const viewport of SIZES) {
	test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
		const isTouch = viewport.width < DESKTOP.width
		test.use({ viewport, hasTouch: isTouch })

		// spec: EDIT-006.1, EDIT-006.2, EDIT-006.3, EDIT-006.13
		test('the dialog opens from Edit, fits, holds still and gives a finger its targets', async ({ page }) => {
			await cull(page, { 'IMG_0001.jpg': JPEG, 'IMG_0001.jpg.xmp': sidecar(EDITED), 'IMG_0002.jpg': JPEG })
			const loupe = await openLoupe(page, 'IMG_0001')
			const inMenu = page.getByRole('menuitem', { name: 'Copy settings', exact: true })
			await openMore(loupe)
			await expect(page.getByRole('menuitem').first()).toBeVisible()
			await expect(inMenu).toHaveCount(viewport.width < DIALOG_FROM ? 0 : 1)
			await page.keyboard.press('Escape')
			await loupe.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
			await settled(page)
			const screen = page.locator('.edit-screen')
			if (viewport.width < RAIL_FROM) {
				await chooseMore(page, screen, 'Copy settings')
			} else {
				await screen.getByRole('button', { name: 'Copy settings', exact: true }).click()
			}
			const dialog = dialogOf(page)
			await expect(row(dialog, 'Crop')).toBeFocused()
			const box = () => page.locator('.copy-settings .modal-container').boundingBox()
			const levels = dialog.locator('.copy-settings__levels')
			const faults = async () => ({ sideways: await scrollsSideways(page), past: await pastTheEdge(page), touch: isTouch ? await touchTargetFaults(dialog) : [], bodyScrolls: await dialog.locator('.dialog__content').evaluate((body) => body.scrollHeight > body.clientHeight) })
			const NONE = { sideways: false, past: [], touch: [], bodyScrolls: false }
			const first = (await box())!
			expect(await faults()).toEqual(NONE)
			for (const each of await dialog.getByRole('checkbox').all()) {
				expect((await each.boundingBox())!.height).toBeGreaterThanOrEqual(ROW_PX - 1)
			}
			const isSheet = viewport.width < DIALOG_FROM
			expect(Math.abs(first.y + first.height - viewport.height) < 1).toBe(isSheet)
			expect(first.width).toBe(isSheet ? viewport.width : 400)
			const [confirmBox, headingBox] = [(await confirm(dialog).boundingBox())!, (await dialog.getByRole('heading').boundingBox())!]
			expect(confirmBox.x + confirmBox.width).toBeGreaterThan(first.x + first.width - 24)
			expect(Math.abs(confirmBox.y + confirmBox.height / 2 - headingBox.y - headingBox.height / 2)).toBeLessThanOrEqual(4)

			await row(dialog, 'Light').click()
			expect(await box()).toEqual(first)
			const levelsBox = await levels.boundingBox()
			await dialog.getByRole('button', { name: 'Choose the settings of Colour' }).click()
			await expect(row(dialog, 'Saturation')).toContainText('+40')
			expect(await box()).toEqual(first)
			expect(await levels.boundingBox()).toEqual(levelsBox)
			expect(await faults()).toEqual(NONE)
			await row(dialog, 'Saturation').click()
			await dialog.getByRole('button', { name: 'Back to all groups' }).click()
			await expect(row(dialog, 'Colour')).toHaveAttribute('aria-checked', 'mixed')
			expect(await box()).toEqual(first)

			await dialog.getByRole('combobox', { name: 'Select' }).selectOption('None')
			await expect(confirm(dialog)).toHaveAttribute('aria-disabled', 'true')
			expect(await box()).toEqual(first)
			await expectAccessible(page, `Copy settings at ${viewport.width} px`)
			await dialog.getByRole('button', { name: 'Close' }).first().click()
			await expect(dialog).toBeHidden()
			await expect(screen).toBeVisible()
			await expect(screen.getByRole('button', { name: viewport.width < RAIL_FROM ? 'More' : 'Copy settings', exact: true })).toBeFocused()
		})
	})
}
