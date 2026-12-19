// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CleanupRun } from '../../../src/logic/cleanup-runs.ts'

import { describe, expect, it } from 'vitest'
import { folderRemovalText, folderSumText, keepersText, pairFollowText, pairTotalsText, recentEndText, recentRunText, removeFolderLabel, removeFolderTitle, restoreResultText, stayText } from '../../../src/duplicates/cleanup-run-text.ts'

const run = (over: Partial<CleanupRun> = {}): CleanupRun => ({ run: 'k', at: 5, copies: 41, files: 45, bytes: 2048, folders: [], left: 0, restored: 0, gone: 0, ...over })
const day = (seconds: number) => `day ${seconds}`

describe('cleanup run texts', () => {
	// spec: DUPLICATES-006.19
	it('says a whole restore in one line and a partial one with each count', () => {
		expect(restoreResultText({ restored: 41, gone: 0, failed: 0 })).toBe('Restored 41 copies from the trash bin.')
		expect(restoreResultText({ restored: 1, gone: 0, failed: 0 })).toBe('Restored 1 copy from the trash bin.')
		expect(restoreResultText({ restored: 38, gone: 2, failed: 1 })).toBe('Restored 38 of 41 copies. 2 are no longer in the trash bin. 1 could not be restored, its place is taken or not writable. Try again.')
		expect(restoreResultText({ restored: 0, gone: 0, failed: 2 })).toBe('Restored 0 of 2 copies. 2 could not be restored, their place is taken or not writable. Try again.')
		expect(restoreResultText({ restored: 0, gone: 0, failed: 0 })).toBe('Restored 0 copies from the trash bin.')
	})

	// spec: DUPLICATES-006.18
	it('names a run by its first folder, the others counted, its space and its day', () => {
		const folder = (path: string) => ({ folderId: 1, path, copies: 1 })
		expect(recentRunText(run({ folders: [folder('Photos/Backup')] }), day)).toBe('41 copies from Photos/Backup · 2 kB · day 5')
		expect(recentRunText(run({ folders: [folder('A'), folder('B')] }), day)).toBe('41 copies from A and 1 more folder · 2 kB · day 5')
		expect(recentRunText(run({ folders: [folder('A'), folder('B'), folder('C')] }), day)).toBe('41 copies from A and 2 more folders · 2 kB · day 5')
		expect(recentRunText(run(), day)).toBe('41 copies · 2 kB · day 5')
		expect([recentEndText(run({ restored: 1, gone: 40 })), recentEndText(run({ gone: 41 }))]).toEqual(['Restored', 'No longer in the trash bin'])
	})

	// spec: DUPLICATES-007.14, DUPLICATES-006.16
	it('counts the pair bar, the folder rows and the groups that stay', () => {
		expect([pairFollowText(1), pairFollowText(398)]).toEqual(['1 group follows the rule', '398 groups follow the rule'])
		expect(pairTotalsText({ groups: 2, copies: 2, files: 3, bytes: 2048 }, 10)).toBe('2 copies (3 files) to the Nextcloud trash bin · saves 2 kB · 10 stay')
		expect(folderSumText({ folder: 'x', copies: 398, files: 412, bytes: 1 })).toBe('398 copies, 412 files')
		expect([keepersText(1), keepersText(3), stayText(1), stayText(14)]).toEqual(['1 photo', '3 photos', '1 group stays for you to decide.', '14 groups stay for you to decide.'])
	})

	// spec: DUPLICATES-006.21
	it('names the empty folder in its button, its confirm and each end', () => {
		expect(removeFolderLabel('Photos/Handy-Backup 2020/DCIM/Camera')).toBe('Remove empty folder Camera…')
		expect(removeFolderTitle('Photos/Camera')).toBe('Move the empty folder Photos/Camera to the trash bin?')
		expect(['removed', 'notEmpty', 'failed'].map((result) => folderRemovalText('Photos/Camera', result as 'removed'))).toEqual([
			'Moved the folder Camera to the trash bin.',
			'Could not move the folder: it is not empty any more.',
			'Could not move the folder. Try again.',
		])
	})
})
