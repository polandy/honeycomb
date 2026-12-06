// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { test as setup } from '@playwright/test'
import { logIn } from '../e2e/server.ts'
import { smokeBackend } from './backend.ts'
import { SMOKE_STATE, smokeTarget } from './environment.ts'

setup('logs in as the smoke account', async ({ page }) => {
	const { user, password } = smokeTarget()
	// Behind an SSO proxy every request carries Basic auth, so there is no session to log in.
	if (smokeBackend() === null) {
		await logIn(page, { username: user, password })
	}
	await page.context().storageState({ path: SMOKE_STATE })
})
