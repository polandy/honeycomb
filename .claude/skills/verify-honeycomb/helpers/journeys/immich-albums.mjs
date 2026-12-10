// Journey immich-albums: alice opens the Immich source on the in-container stub, sees its albums and culls one.
import { expect } from '@playwright/test'
import { logIn, run, shot, step } from './lib.mjs'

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
	// Alice has no folders: a library root and an empty folder list show the connection's block alone.
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: [], nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	const requesttoken = await page.locator('head').getAttribute('data-requesttoken')
	const saved = await page.request.put('/index.php/apps/honeycomb/api/v1/settings/lists/libraryRoots', { data: { items: ['/Library'] }, headers: { requesttoken } })
	expect(saved.status(), await saved.text()).toBe(200)
	await page.reload()
	const roots = page.locator('.immich-roots__connection').filter({ has: page.getByRole('heading', { name: 'Family phones' }) })
	const album = roots.getByRole('article', { name: 'Favourites 2026' })
	const line = page.locator('.folders-progress__albums')
	await expect(roots.getByRole('article').nth(0)).toContainText('Library')
	await expect(roots.getByRole('article', { name: 'Family summer' })).toContainText('Shared')
	// The row draws its '·' separators in CSS, so the rendered text holds the counts without them.
	await expect(album).toContainText('12 photos')
	await expect(album).toContainText('12 undecided')
	await expect(line).toContainText('Immich albums done: 0 of 2')
	await shot(page, '04-folders-album-rows.png')
	step('Folders: Family phones rows Library, Favourites 2026 (12 photos · 12 undecided), Family summer (Shared); Immich albums done: 0 of 2')

	await album.getByRole('button', { name: 'Mark done: Favourites 2026' }).click()
	await expect(page.getByText('Marked Favourites 2026 done')).toBeVisible()
	await expect(album.getByRole('button', { name: 'Reopen Favourites 2026' })).toBeVisible()
	await expect(line).toContainText('Immich albums done: 1 of 2')
	await shot(page, '05-album-done.png')
	await page.reload()
	await expect(album.getByRole('button', { name: 'Reopen Favourites 2026' })).toBeVisible()
	await album.getByRole('button', { name: 'Reopen Favourites 2026' }).click()
	await expect(album.getByRole('button', { name: 'Mark done: Favourites 2026' })).toBeVisible()
	await expect(line).toContainText('Immich albums done: 0 of 2')
	step('Mark done: toast, Done state and 1 of 2, kept after reload; Reopen: Mark done back, 0 of 2')
	return { user: user.username }
})
