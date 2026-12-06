// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { test as setup } from '@playwright/test'
import { logIn } from '../e2e/server.ts'
import { ACCEPTANCE_STATE, acceptanceFolder, acceptanceTarget } from './environment.ts'

setup('logs in as the acceptance account', async ({ page }) => {
	const { user, password } = acceptanceTarget()
	acceptanceFolder()
	await logIn(page, { username: user, password })
	await page.context().storageState({ path: ACCEPTANCE_STATE })
})
