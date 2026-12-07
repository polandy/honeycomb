// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

import { expect } from '@playwright/test'

/** Ticks the folder in Destination's inline tree and waits for the breadcrumb to name it. */
export async function chooseTarget(dialog: Locator, target: string): Promise<void> {
	await dialog.getByRole('treeitem', { name: target }).click()
	await expect(dialog.getByRole('group', { name: 'The photos will land in' })).toContainText(target)
}

/** Presses Next until Confirm is on screen. */
export async function toConfirm(dialog: Locator): Promise<void> {
	await dialog.getByRole('button', { name: 'Next: new names' }).click()
	await dialog.getByRole('button', { name: 'Next: confirm' }).click()
	await expect(dialog.locator('.move-steps [aria-current="step"]')).toHaveText('3Confirm')
}
