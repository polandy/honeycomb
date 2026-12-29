// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { occ } from './server.ts'

const JOB = 'OCA\\Honeycomb\\BackgroundJob\\HashLibraryFiles'
const MOST_PASSES = 8

/** Runs the queued hashing jobs of the Duplicates scan now, as cron would, until none is left. */
export async function runHashing(): Promise<void> {
	for (let pass = 0; pass < MOST_PASSES; pass++) {
		const jobs = JSON.parse(await occ(['background-job:list', `--class=${JOB}`, '--output=json'])) as { id: number }[]
		if (jobs.length === 0) {
			return
		}
		await occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
	}
	throw new Error(`the hashing job was still queued after ${MOST_PASSES} runs`)
}

/** Presses the scan button, waits until the server has queued the run, then runs its hashing jobs. */
export async function scanAndHash(page: Page, button: 'Scan again' | 'Scan library'): Promise<void> {
	const queued = page.waitForResponse((response) => response.url().endsWith('/api/v1/duplicates/run') && response.request().method() === 'POST')
	await page.getByRole('button', { name: button }).click()
	expect((await queued).ok()).toBe(true)
	await runHashing()
}

/** Shows the group list: the page opens on the folder pairs (DUPLICATES-004.13). */
export async function showGroups(page: Page): Promise<void> {
	await page.getByRole('tab', { name: 'By group' }).click()
}
