// Journey immich-albums: alice opens the Immich source on the in-container stub, sees its albums and culls one.
import { expect } from '@playwright/test'
import { JPEG, logIn, run, shot, step, webdav } from './lib.mjs'

// The e2e connections file gives alice two connections to the stub Immich (tests/fixtures/immich/e2e/).
const user = { username: 'alice', password: 'honeycomb-e2e-alice-password' }
// A day after the stub's newest upload, so the default month holds all of it.
const STUB_TODAY = new Date(Date.UTC(2026, 10, 20, 12))

await run(async (page) => {
	await page.clock.setFixedTime(STUB_TODAY)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await page.getByRole('button', { name: 'Immich', exact: true }).click()
	const main = page.getByRole('main')
	await expect(main).toContainText('3,660 of 3,660 photos')
	await page.getByRole('gridcell', { name: /^PXL_E2E_0001,/ }).waitFor()
	await shot(page, '01-immich-library.png')
	step('pressed Immich: Family phones library, 3,660 of 3,660 photos, newest tile PXL_E2E_0001')

	const navigation = page.getByRole('navigation', { name: 'honeycomb navigation' })
	const rows = navigation.getByRole('button', { name: /^(Library|Favourites 2026|Family summer)/ })
	await expect(rows).toHaveText([/^Library\s*All phone uploads$/, /^Favourites 2026\s*12 photos · 12 undecided · Nov 18, 2026$/, /^Family summer\s*Shared\s*Empty$/])
	step('navigation lists Library, Favourites 2026 (12 photos · 12 undecided · Nov 18, 2026) and Family summer (Shared, Empty)')

	await navigation.getByRole('button', { name: /^Favourites 2026/ }).click()
	await expect(main).toContainText('12 of 12 photos')
	await expect(page.getByRole('gridcell', { name: /^PXL_E2E_0012,/ })).toBeVisible()
	await expect(page.getByRole('gridcell', { name: /^PXL_E2E_0013,/ })).toHaveCount(0)
	await shot(page, '02-album-open.png')
	step('opened Favourites 2026: 12 of 12 photos, PXL_E2E_0012 shown, PXL_E2E_0013 not')

	await navigation.getByRole('button', { name: /^Family summer/ }).click()
	await expect(main).toContainText('This album has no photos yet.')
	await navigation.getByRole('button', { name: /^Library/ }).click()
	await expect(main).toContainText('3,660 of 3,660 photos')
	await shot(page, '03-back-to-library.png')
	step('opened Family summer: This album has no photos yet.; Library: back to 3,660 of 3,660 photos')

	// The page reopens on the source last chosen (IMMICH-001.30): go back to Nextcloud first.
	await page.getByRole('button', { name: 'Nextcloud', exact: true }).click()
	await page.goto('/index.php/apps/honeycomb/')
	const dav = await webdav(page, user.username)
	// Alice is a fixed user: a second run on the instance finds the folders already there.
	for (const folder of ['Library', 'Library/Holiday']) {
		if (!(await dav.exists(folder))) {
			await dav.mkcol(folder)
		}
	}
	await dav.put('Library/Holiday/IMG_0001.jpg', JPEG)
	step('uploaded Library/Holiday/IMG_0001.jpg over WebDAV')
	const requesttoken = await page.locator('head').getAttribute('data-requesttoken')
	const saved = await page.request.put('/index.php/apps/honeycomb/api/v1/settings/lists/libraryRoots', { data: { items: ['/Library'] }, headers: { requesttoken } })
	expect(saved.status(), await saved.text()).toBe(200)
	await page.reload()
	const home = page.locator('.folders-home')
	// The row first: the absence checks below are only worth something on a loaded list.
	await expect(home.getByRole('article', { name: 'Holiday', exact: true })).toContainText(/1 photo\s*1 undecided/)
	await expect(home.getByRole('article')).toHaveCount(1)
	await expect(home.getByText('Family phones')).toHaveCount(0)
	await expect(home.getByText('Immich albums done')).toHaveCount(0)
	await expect(home.getByRole('button', { name: /^Mark done: Favourites/ })).toHaveCount(0)
	await shot(page, '04-folders-no-immich.png')
	step('Folders of the Nextcloud source: one row, Holiday with 1 photo, 1 undecided; no Family phones heading, no album rows, no Immich albums done line')
	return { user: user.username }
})
