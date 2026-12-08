// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { restoreReason } from '../../../src/trash/rejects-text.ts'

describe('restoreReason', () => {
	// spec: DELETE-005.17, DELETE-005.19
	it.each([
		['notInTrash', 'No longer in the trash bin'],
		['conflict', 'A file of that name is in its place'],
		['folderGone', 'Its folder is gone'],
		['notPermitted', 'You may not write to its folder'],
		['skipped', 'Not tried, because another file of this photo could not come back'],
		['somethingNew', 'Could not restore the file'],
	])('names why %s did not come back', (result, reason) => {
		expect(restoreReason(result)).toBe(reason)
	})
})
