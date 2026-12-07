// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { serverLog } from './server.ts'

// spec: APP-001.35, APP-004.13, APP-004.14
test('writes an unexpected page error to the server log without the user path', async ({ page }) => {
	const marker = `e2e-${randomUUID()}`
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.locator('#honeycomb')).toHaveAttribute('data-client-error-log', 'true')
	const reported = page.waitForResponse((response) => response.url().endsWith('/apps/honeycomb/api/v1/client-errors'))

	await page.evaluate((message) => window.dispatchEvent(new ErrorEvent('error', { error: new Error(message) })), `${marker} at /Photos/Secret trip/IMG_0001.jpg`)

	expect((await reported).status()).toBe(204)
	await expect(page.getByRole('alert').filter({ hasText: 'Something went wrong' })).toBeVisible()
	// The route logs before it answers, so the line is there once the 204 arrived.
	const line = serverLog().split('\n').find((logged) => logged.includes(marker)) ?? ''
	expect(line).toContain('honeycomb client error')
	expect(line).toContain(`${marker} at <path> <path>`)
	expect(line).not.toContain('Photos')
})
