// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'

// spec: APP-001.31
test('shows one error toast for an error thrown inside the page', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/')
	page.on('pageerror', () => {})

	await page.evaluate(() => {
		for (let i = 0; i < 3; i++) {
			void Promise.reject(new Error('thrown by the e2e test'))
		}
	})

	const alert = page.getByRole('alert').filter({ hasText: 'Something went wrong. Reload the page before you continue.' })
	await expect(alert).toBeVisible()
	await expect(alert.getByRole('button', { name: 'Reload', exact: true })).toBeVisible()
	await alert.screenshot({ path: testInfo.outputPath('unexpected-error-toast.png') })
})
