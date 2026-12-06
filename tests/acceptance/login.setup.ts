// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { test as setup } from '@playwright/test'
import { logIn } from '../e2e/server.ts'
import { smokeBackend } from '../smoke/backend.ts'
import { ACCEPTANCE_STATE, acceptanceFolder, acceptanceTarget } from './environment.ts'

setup('logs in as the acceptance account', async ({ page }) => {
	const { user, password } = acceptanceTarget()
	acceptanceFolder()
	// Behind an SSO proxy every request carries Basic auth, so there is no session to log in.
	if (smokeBackend() === null) {
		await logIn(page, { username: user, password })
	}
	await page.context().storageState({ path: ACCEPTANCE_STATE })
})
