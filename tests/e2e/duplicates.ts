// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { occ } from './server.ts'

const JOB = 'OCA\\Honeycomb\\BackgroundJob\\HashLibraryFiles'
const MOST_PASSES = 8

/** Runs the queued hashing jobs of the Duplicates scan now, as cron would, until none is left. */
export function runHashing(): void {
	for (let pass = 0; pass < MOST_PASSES; pass++) {
		const jobs = JSON.parse(occ(['background-job:list', `--class=${JOB}`, '--output=json'])) as { id: number }[]
		if (jobs.length === 0) {
			return
		}
		occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
	}
	throw new Error(`the hashing job was still queued after ${MOST_PASSES} runs`)
}

/** Shows the group list: the page opens on the folder pairs (DUPLICATES-004.13). */
export async function showGroups(page: Page): Promise<void> {
	await page.getByRole('tab', { name: 'By group' }).click()
}
