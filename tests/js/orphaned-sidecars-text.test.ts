// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecarSkip } from '../../src/logic/orphaned-sidecars.ts'

import { describe, expect, it } from 'vitest'
import { folderText, interruptedScanText, moveEndText, moveProgressText, moveText, notSentText, reportText, scanEndText, scanFactsText, scanProgressText, skipReason, totalText } from '../../src/trash/orphaned-sidecars-text.ts'

describe('orphaned sidecar texts', () => {
	// spec: XMP-009.11
	it('counts the sidecars in the total, a folder and the confirmation', () => {
		expect(totalText(1, 2048)).toContain('1 orphaned sidecar,')
		expect(totalText(3, 2048)).toContain('3 orphaned sidecars,')
		expect(folderText('/Photos', 2, 2048)).toContain('/Photos – 2 sidecars,')
		expect(moveText(1)).toBe('Move 1 sidecar to trash')
		expect(moveText(3)).toBe('Move 3 sidecars to trash')
	})

	// spec: XMP-009.12
	it('reports what moved and what was skipped', () => {
		expect(reportText(2, 1)).toBe('2 moved to the trash bin, 1 skipped')
		expect(notSentText(1)).toBe('1 sidecar got no answer from the server; find orphaned sidecars again to see which stayed.')
		expect(notSentText(1834)).toBe('1,834 sidecars got no answer from the server; find orphaned sidecars again to see which stayed.')
	})

	// spec: XMP-009.12
	it.each<[OrphanedSidecarSkip, string]>([
		['notOrphaned', 'A photo or video it belongs to is in its folder now'],
		['notFound', 'File is gone; find orphaned sidecars again'],
		['changed', 'File changed since the scan; find orphaned sidecars again'],
		['notPermitted', 'You may not delete this file'],
		['locked', 'File is locked (another process is writing to it)'],
	])('says why a %s sidecar stayed', (reason, text) => {
		expect(skipReason(reason)).toBe(text)
	})

	// spec: XMP-009.12
	it('words the trash bin reasons like the delete flow and falls back for any other', () => {
		expect(skipReason('noTrashBin')).not.toBe('')
		expect(skipReason('tooLarge')).not.toBe('')
		expect(skipReason('other' as OrphanedSidecarSkip)).toBe('Could not move the file to the trash bin')
	})
})

describe('orphaned sidecar run texts', () => {
	// spec: XMP-009.20
	it('says the progress of the scan and of the move', () => {
		expect(scanProgressText(120)).toBe('Looking… 120 found so far')
		expect(scanFactsText(4096, 3, '/Photos/2024')).toBe('4 kB · 3 folders · /Photos/2024')
		expect(scanFactsText(1024, 1, '/')).toBe('1 kB · 1 folder · /')
		expect(moveProgressText(120, 370)).toBe('120 of 370 sidecars moved')
		expect(moveProgressText(0, 1)).toBe('0 of 1 sidecar moved')
	})

	// spec: XMP-009.22
	it('says each end of the scan and of the move', () => {
		expect(scanEndText('done', 3, 4096)).toBe('3 orphaned sidecars, 4 kB')
		expect(scanEndText('stopped', 3, 4096)).toBe('Stopped: 3 orphaned sidecars found so far, 4 kB')
		expect(scanEndText('failed', 0, 0)).toBe('Could not look for orphaned sidecars. Nothing was found. Try again.')
		expect(moveEndText('done', { trashed: 3, skipped: [], notSent: 0 }, 4096, 3)).toBe('Moved 3 sidecars to trash · 4 kB freed')
		expect(moveEndText('partial', { trashed: 2, skipped: [{ path: '/a.xmp', reason: 'locked' }], notSent: 1 }, 2048, 4)).toBe('Moved 2 sidecars to trash · 2 kB freed · 1 failed · 1 not sent')
		expect(moveEndText('stopped', { trashed: 25, skipped: [], notSent: 75 }, 250, 100)).toBe('Stopped: moved 25 of 100 sidecars to trash')
		expect(moveEndText('failed', { trashed: 0, skipped: [], notSent: 5 }, 0, 5)).toBe('Could not move the sidecars to trash. Nothing was moved. Try again.')
	})

	// spec: XMP-009.22
	it('names the interrupted scan', () => {
		expect(interruptedScanText(1, '/Photos')).toBe('The last scan stopped when honeycomb was left, with 1 found in /Photos.')
	})
})
