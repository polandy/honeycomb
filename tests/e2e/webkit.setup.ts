// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test as setup } from '@playwright/test'

// The first WebKit start of a CI job loads its processes cold (20.7 s once); here it spends no case's budget.
setup('starts WebKit and renders the login page', async ({ page }) => {
	await page.goto('/index.php/login')

	await expect(page.getByLabel('Account name or email')).toBeVisible()
})
