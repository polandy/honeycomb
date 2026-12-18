// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { folderName, isCleanupRun, isEmptyFolder, isRunRestore } from '../../../src/logic/cleanup-runs.ts'

const run = { run: 'abcdefgh12345678', at: 100, copies: 2, files: 3, bytes: 900, folders: [{ folderId: 7, path: 'Photos/Backup', copies: 2 }], left: 2, restored: 0, gone: 0 }

describe('cleanup runs', () => {
	// spec: DUPLICATES-006.18
	it('takes a run as the server sends it and refuses one with a missing or bad count', () => {
		expect(isCleanupRun(run)).toBe(true)
		expect(isCleanupRun({ ...run, run: '' })).toBe(false)
		expect(isCleanupRun({ ...run, left: -1 })).toBe(false)
		expect(isCleanupRun({ ...run, folders: [{ folderId: 7, path: 'x' }] })).toBe(false)
		expect(isCleanupRun({ ...run, folders: null })).toBe(false)
		expect(isCleanupRun(null)).toBe(false)
	})

	// spec: DUPLICATES-006.19
	it('takes a restore answer with its three counts only', () => {
		expect(isRunRestore({ restored: 1, gone: 1, failed: 0 })).toBe(true)
		expect(isRunRestore({ restored: 1, gone: 1 })).toBe(false)
		expect(isRunRestore('restored')).toBe(false)
	})

	// spec: DUPLICATES-006.20
	it('takes an empty folder and names a folder by its last segment', () => {
		expect(isEmptyFolder({ folderId: 7, path: 'Photos/Backup' })).toBe(true)
		expect(isEmptyFolder({ folderId: 1.5, path: 'Photos' })).toBe(false)
		expect([folderName('Photos/Handy-Backup 2020/DCIM/Camera'), folderName('Camera/'), folderName('')]).toEqual(['Camera', 'Camera', ''])
	})
})
