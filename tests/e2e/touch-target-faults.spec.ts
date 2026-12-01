// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { touchTargetFaults } from './touch-targets.ts'

test('measures a hit area narrower than 44 px exactly and passes a wide one', async ({ page }) => {
	await page.setContent('<button style="all: unset; position: fixed; left: 10px; top: 10px; width: 30px; height: 300px">a</button><button style="all: unset; position: fixed; left: 100px; top: 10px; width: 300px; height: 300px">b</button>')
	expect(await touchTargetFaults(page.locator('body'))).toEqual(['hit area 30×44: button "a" 30×300 at 10,10'])
})
