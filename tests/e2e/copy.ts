// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { ADMIN } from './admin.ts'
import { containerShell, occ, requestsAnswered, sql } from './server.ts'

const JOB = 'OCA\\Honeycomb\\BackgroundJob\\CopyPhotos'
const MOST_PASSES = 8

/** Puts `count` JPEGs `IMG_0001.jpg` … into a new folder of `owner` on the server and scans it once; an upload per file costs most of a test's time. */
export async function seedPhotos(folder: string, count: number, jpeg: Buffer, owner: string = ADMIN.username): Promise<void> {
	await requestsAnswered()
	containerShell([
		'set -e',
		`mkdir -p '/var/www/html/data/${owner}/files/${folder}' && cd '/var/www/html/data/${owner}/files/${folder}'`,
		`echo ${jpeg.toString('base64')} | base64 -d > IMG_0001.jpg`,
		`for i in $(seq 2 ${count}); do cp IMG_0001.jpg "$(printf 'IMG_%04d.jpg' "$i")"; done`,
	].join('\n'))
	await occ(['files:scan', '--path', `/${owner}/files/${folder}`])
}

/** Runs the queued copy job now, as cron would, until none is left. */
export async function runCopyJobs(): Promise<void> {
	for (let pass = 0; pass < MOST_PASSES; pass++) {
		const jobs = JSON.parse(await occ(['background-job:list', `--class=${JOB}`, '--output=json'])) as { id: number }[]
		if (jobs.length === 0) {
			return
		}
		await occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
	}
	throw new Error(`the copy job was still queued after ${MOST_PASSES} runs`)
}

/** Runs what is queued, then forgets every copy job, so no later spec finds an ended strip. */
export async function clearCopyJobs(page: Page): Promise<void> {
	// A live page could still write between the runs and the statements below.
	await requestsAnswered(page)
	await runCopyJobs()
	sql('DELETE FROM *PREFIX*honeycomb_copy_items')
	sql('DELETE FROM *PREFIX*honeycomb_copy_jobs')
}

/** The response of the request that starts a copy job. */
export const copyStarted = (page: Page) => page.waitForResponse((response) => response.url().endsWith('/api/v1/copy/jobs') && response.request().method() === 'POST')

/** The response of the request that undoes a copy job. */
export const copyUndone = (page: Page) => page.waitForResponse((response) => /\/api\/v1\/copy\/jobs\/\d+\/undo$/.test(response.url()) && response.request().method() === 'POST')

/** Opens *Copy…* on the clicked photos of the grid and returns its dialog. */
export async function openCopy(page: Page, photos: string[] | 'all', title: string): Promise<Locator> {
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	if (photos === 'all') {
		await page.getByRole('button', { name: '0 selected' }).click()
		await page.getByRole('menuitem', { name: 'Select all (filtered)' }).click()
	} else {
		for (const photo of photos) {
			await grid.getByRole('gridcell', { name: photo }).click()
		}
	}
	return page.getByRole('dialog', { name: title })
}

/** Chooses the folder in the dialog's tree, in the scope that shows it, and goes on to *What to copy*. */
export async function chooseCopyTarget(dialog: Locator, folder: string, scope: 'Library' | 'All files'): Promise<void> {
	await dialog.getByRole('radio', { name: scope }).click()
	await dialog.getByRole('treeitem', { name: folder }).click()
	await expect(dialog.locator('.copy-dialog__target')).toContainText(folder)
	await dialog.getByRole('button', { name: 'Next: what to copy' }).click()
}
