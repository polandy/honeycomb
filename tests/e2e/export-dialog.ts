// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect } from '@playwright/test'

export const dialogOf = (page: Page) => page.locator('.export-dialog[role=dialog]')

/** Waits for the dialog's own end of loading and rendering, which is software WebGL here, then checks it ended ready. */
export async function exportReady(page: Page): Promise<void> {
	await page.locator('.export-dialog[role=dialog]:not([data-state="loading"], [data-state="rendering"])').waitFor()
	await expect(dialogOf(page)).toHaveAttribute('data-state', 'ready')
}
