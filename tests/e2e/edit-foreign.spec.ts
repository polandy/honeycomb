// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { touchTargetFaults } from './touch-targets.ts'
import { press } from './touch.ts'

const NOTE = 'Some settings from another program are not shown here.'
/** The one element that scrolls sideways inside Edit: the sheet's tabs, and the filmstrip. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .loupe-filmstrip__strip'

const CURVE = `<crs:ToneCurvePV2012>
    <rdf:Seq>
     <rdf:li>0, 0</rdf:li>
     <rdf:li>128, 140</rdf:li>
     <rdf:li>255, 255</rdf:li>
    </rdf:Seq>
   </crs:ToneCurvePV2012>`

const SIDECAR = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/">
   <crs:HasSettings>True</crs:HasSettings>
   <crs:PostCropVignetteStyle>2</crs:PostCropVignetteStyle>
   <crs:PostCropVignetteRoundness>-15</crs:PostCropVignetteRoundness>
   ${CURVE}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`

/** The container has no GPU, so Chromium draws WebGL2 in software. */
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

/** Culls a new folder of one photo with another program's sidecar and opens the loupe on it. */
async function openForeign(page: Page): Promise<{ loupe: Locator, folder: string }> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Elsewhere ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, Buffer.from(SIDECAR))
	const loupe = await openLoupe(page, folder)
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await expect(loupe.locator('.loupe-title-row .edit-chip--elsewhere')).toBeVisible()
	return { loupe, folder }
}

/** Opens the loupe on the folder's photo, at the viewport's size from the start. */
async function openLoupe(page: Page, folder: string): Promise<Locator> {
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	return page.getByRole('dialog', { name: 'Loupe' })
}

/** Waits until the edit screen draws nothing, loads nothing and saves nothing. */
async function settled(page: Page): Promise<Locator> {
	const screen = page.locator('.edit-screen')
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await expect(screen.getByRole('slider').first()).not.toHaveAttribute('aria-disabled', 'true')
	return screen
}

/** Opens Edit and takes the mouse off whatever lies under it, whose tooltip would cover the next target. */
async function openEdit(page: Page, loupe: Locator): Promise<Locator> {
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = await settled(page)
	await screen.locator('.edit-stage').hover()
	return screen
}

/** The text of the photo's sidecar. */
async function sidecar(page: Page, folder: string): Promise<string> {
	const answer = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })
	expect(answer.status()).toBe(200)
	return answer.text()
}

/** The tone curve's element as the file holds it, and the two vignette values beside it. */
function foreignParts(text: string) {
	return {
		curve: /<crs:ToneCurvePV2012>[\s\S]*?<\/crs:ToneCurvePV2012>/.exec(text)?.[0],
		style: /crs:PostCropVignetteStyle(?:="|>)([^"<]*)/.exec(text)?.[1],
		roundness: /crs:PostCropVignetteRoundness(?:="|>)([^"<]*)/.exec(text)?.[1],
	}
}
const KEPT = { curve: CURVE, style: '2', roundness: '-15' }

/** The box of each element, to tell that a state change moved nothing. */
const boxes = (elements: Locator[]) => Promise.all(elements.map((element) => element.boundingBox()))

/** The elements that reach past the viewport, those inside a named scroller aside. */
function pastTheEdge(page: Page) {
	return page.evaluate((scrollers) => [...document.querySelectorAll('.edit-screen *, .photo-loupe *')]
		.filter((element) => element.closest(scrollers) === null && getComputedStyle(element).visibility !== 'hidden' && element.getBoundingClientRect().width > 0 && !element.closest('.loupe-stage, .edit-stage, .hidden-visually'))
		.filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
		.map((element) => element.className.toString()), SCROLLS_SIDEWAYS)
}
const scrollsSideways = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > document.scrollingElement!.clientWidth)

/** Waits until the look-alike lookup is answered and the path is fitted, or the name opens it in its place. */
async function titleRowSettled(loupe: Locator): Promise<void> {
	await expect(loupe.getByRole('button', { name: 'No copies or similar photos' })).toBeVisible()
	await expect(loupe.locator('nav.loupe-context[data-fitted], .loupe-title-row__name button').first()).toBeAttached()
}

/** The chip's smaller side, which a finger needs 44 px of. */
async function smallerSide(chip: Locator): Promise<number> {
	const box = (await chip.boundingBox())!
	return Math.min(box.width, box.height)
}
/** The controls of a row a finger could not use, but the look-alike chip, whose size is its own spec's. */
const faultsOf = async (row: Locator) => (await touchTargetFaults(row)).filter((fault) => !/copies (and|or) similar/i.test(fault))

/** Sets Exposure with the keyboard, saves, and waits for the write. */
async function raiseExposureAndSave(page: Page, screen: Locator) {
	await screen.getByRole('slider', { name: 'Exposure' }).press('ArrowRight')
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await writesSettled(page)
}

// spec: EDIT-001.8, EDIT-004.19, EDIT-004.20
test('a tone curve raises the chip, and a save and a reset leave its bytes as they were', async ({ page }) => {
	const { loupe, folder } = await openForeign(page)
	const row = loupe.locator('.loupe-title-row')
	await expect(row.locator('.edit-chip')).toHaveText(['Edited elsewhere'])

	await raiseExposureAndSave(page, await openEdit(page, loupe))

	await expect(row.locator('.edit-chip')).toHaveText(['Edited', 'Edited elsewhere'])
	const edited = await sidecar(page, folder)
	expect(edited).toContain('Exposure2012')
	expect(foreignParts(edited)).toEqual(KEPT)

	const screen = await openEdit(page, loupe)
	await expect(screen.locator('.edit-title-row .edit-chip')).toHaveText(['Edited elsewhere'])
	await screen.getByRole('button', { name: 'What is saved' }).click()
	const dialog = page.getByRole('dialog', { name: 'What is saved' })
	await expect(dialog.getByRole('listitem').filter({ hasText: 'crs:ToneCurvePV2012' })).toBeVisible()
	await expect(dialog.getByText(NOTE)).toBeVisible()
	await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
	await screen.getByRole('button', { name: 'Reset edit' }).click()
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await writesSettled(page)

	await expect(row.locator('.edit-chip')).toHaveText(['Edited elsewhere'])
	const reset = await sidecar(page, folder)
	expect(reset).not.toContain('Exposure2012')
	expect(foreignParts(reset)).toEqual(KEPT)
})

const PHONE_SIZES = [{ width: 360, height: 740 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }]
const WIDE_SIZES = [{ width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]
const SIZES = [...PHONE_SIZES, ...WIDE_SIZES]

/** Opens the loupe anew at each size, since the title row's path is fitted as it mounts, and checks the chip's row. */
async function checkLoupeAt(page: Page, loupe: Locator, folder: string, sizes: typeof SIZES) {
	for (const size of sizes) {
		await page.setViewportSize(size)
		await openLoupe(page, folder)
		const chip = loupe.locator('.loupe-title-row .edit-chip--elsewhere')
		await expect(chip).toBeVisible()
		await expect(chip).toHaveText('Edited elsewhere')
		expect(await scrollsSideways(page), `loupe ${size.width}`).toBe(false)
		expect(await pastTheEdge(page), `loupe ${size.width}`).toEqual([])
		await titleRowSettled(loupe)
		expect(await faultsOf(loupe.locator('.loupe-title-row')), `loupe ${size.width}`).toEqual([])
		expect(await smallerSide(chip), `loupe ${size.width}`).toBeGreaterThanOrEqual(44)
	}
}

test.describe('on a touch screen', () => {
	test.use({ viewport: SIZES[0]!, hasTouch: true })

	// spec: EDIT-004.19
	test('a tap on the chip shows the note, and the chip keeps the loupe in place and in reach on a phone', async ({ page }) => {
		const { loupe, folder } = await openForeign(page)
		await checkLoupeAt(page, loupe, folder, PHONE_SIZES)
		await page.setViewportSize(SIZES[0]!)
		const chip = loupe.locator('.loupe-title-row .edit-chip--elsewhere')
		await page.clock.install()
		await press(page, chip, 50)
		await expect(page.locator('#honeycomb-tip')).toContainText(NOTE)
		await page.clock.resume()
	})

	// spec: EDIT-004.19
	test('the chip keeps the loupe in place and in reach on wider screens', async ({ page }) => {
		const { loupe, folder } = await openForeign(page)
		await checkLoupeAt(page, loupe, folder, WIDE_SIZES)
	})

	// spec: EDIT-004.19
	test('the chip keeps every control of Edit in place and in reach', async ({ page }) => {
		const { loupe } = await openForeign(page)
		const screen = await openEdit(page, loupe)
		const titleRow = screen.locator('.edit-title-row')
		const buttons = [titleRow.getByRole('button', { name: 'Cancel' }), titleRow.getByRole('button', { name: 'Done' })]
		for (const size of SIZES) {
			await page.setViewportSize(size)
			await settled(page)
			await expect(titleRow.locator('.edit-chip--elsewhere')).toBeVisible()
			expect(await scrollsSideways(page), `edit ${size.width}`).toBe(false)
			expect(await pastTheEdge(page), `edit ${size.width}`).toEqual([])
			expect(await touchTargetFaults(titleRow), `edit ${size.width}`).toEqual([])
			expect(await smallerSide(titleRow.locator('.edit-chip--elsewhere')), `edit ${size.width}`).toBeGreaterThanOrEqual(44)
			const before = await boxes(buttons)
			await screen.getByRole('slider').first().press('ArrowRight')
			expect(await boxes(buttons), `edit ${size.width}`).toEqual(before)
		}
	})
})
