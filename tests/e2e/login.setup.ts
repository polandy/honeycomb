// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test as setup } from '@playwright/test'
import { ADMIN, ADMIN_STATE } from './admin.ts'
import { dismissWhatsNew, dismissXmpSetup, E2E_SETTINGS, putSettings } from './cull.ts'
import { logIn, occ } from './server.ts'

setup('logs in as the admin', async ({ page }) => {
	// WebKit without a GPU blurs the whole content area on the CPU at every repaint (docs/dev/02-workflow.md §2.3).
	await occ(['user:setting', ADMIN.username, 'theming', 'force_enable_blur_filter', 'no'])
	await logIn(page, ADMIN)
	await expect(page.locator('body')).toHaveCSS('--filter-background-blur', 'none')
	await putSettings(page, E2E_SETTINGS)
	await dismissXmpSetup(page)
	await dismissWhatsNew(page)

	await page.context().storageState({ path: ADMIN_STATE })
})
