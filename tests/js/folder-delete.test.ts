// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderContentsCount } from '../../src/folders/folder-delete.ts'

import { describe, expect, it } from 'vitest'
import { confirmButton, contentsLines, deleteEntry, outcomeOf, outcomeText, restoreCodeOf, restoreText } from '../../src/folders/folder-delete.ts'
import { formatFileSize } from '../../src/shared/l10n.ts'

const ALL = 31
const NO_DELETE = 31 - 8
const EMPTY: FolderContentsCount = { photos: 0, pairs: 0, sidecars: 0, others: 0, subfolders: 0, bytes: 0, picked: 0, shares: 0 }
const MIB = 1024 ** 2

describe('the entry *Delete folder…*', () => {
	// spec: DELETE-007.1
	it('is enabled for a folder the user may delete inside a root', () => {
		expect(deleteEntry({ path: '/Photos/2019/Trip', permissions: ALL }, ['/Photos'], false)).toEqual({ state: 'enabled' })
	})

	// spec: DELETE-007.1
	it('is enabled for a level without a row of its own, the server checking the permission', () => {
		expect(deleteEntry({ path: '/Photos/2019', permissions: null }, ['/Photos'], false)).toEqual({ state: 'enabled' })
	})

	// spec: DELETE-007.1
	it('is disabled with its reason for a library root, also written with a trailing slash', () => {
		const root = { state: 'disabled', reason: 'A library root stays; remove it in the library setup first' }
		expect(deleteEntry({ path: '/Photos', permissions: ALL }, ['/Photos'], false)).toEqual(root)
		expect(deleteEntry({ path: '/Phone', permissions: ALL }, ['/Photos', '/Phone/'], false)).toEqual(root)
	})

	// spec: DELETE-007.1
	it('is disabled with its reason without the delete permission', () => {
		expect(deleteEntry({ path: '/Photos/Shared', permissions: NO_DELETE }, ['/Photos'], false)).toEqual({ state: 'disabled', reason: 'You may not delete this folder' })
	})

	// spec: DELETE-007.1
	it('is hidden while the admin protects the originals, whatever else holds', () => {
		expect(deleteEntry({ path: '/Photos/2019/Trip', permissions: ALL }, ['/Photos'], true)).toEqual({ state: 'hidden' })
		expect(deleteEntry({ path: '/Photos', permissions: NO_DELETE }, ['/Photos'], true)).toEqual({ state: 'hidden' })
	})
})

describe('the confirm button', () => {
	// spec: DELETE-007.2
	it('names no photo, one photo and 412 photos', () => {
		expect(confirmButton(EMPTY, false)).toEqual({ label: 'Move folder to trash', reason: null })
		expect(confirmButton({ ...EMPTY, photos: 1 }, false)).toEqual({ label: 'Move folder and 1 photo to trash', reason: null })
		expect(confirmButton({ ...EMPTY, photos: 412 }, false)).toEqual({ label: 'Move folder and 412 photos to trash', reason: null })
		expect(confirmButton({ ...EMPTY, photos: 12_345 }, false).label).toBe('Move folder and 12,345 photos to trash')
	})

	// spec: DELETE-007.3
	it('needs the tick for a shared folder', () => {
		expect(confirmButton({ ...EMPTY, photos: 412, shares: 2 }, false)).toEqual({ label: 'Move folder and 412 photos to trash', reason: 'Tick the box to end the shares' })
		expect(confirmButton({ ...EMPTY, photos: 412, shares: 2 }, true)).toEqual({ label: 'Move folder and 412 photos to trash', reason: null })
	})

	// spec: DELETE-007.2
	it('waits for the count', () => {
		expect(confirmButton(null, false)).toEqual({ label: 'Move folder to trash', reason: 'Counting what is in the folder…' })
	})
})

describe('the confirm\'s lines', () => {
	// spec: DELETE-007.2
	it('names each part that is not zero, the size, the picked photos and the trash bin', () => {
		expect(contentsLines({ photos: 412, pairs: 206, sidecars: 206, others: 3, subfolders: 4, bytes: 512 * MIB, picked: 18, shares: 0 })).toEqual([
			'412 photos in 206 pairs · 206 XMP sidecars · 3 other files · 4 subfolders · 512 MB',
			'18 of them are picked.',
			'You can restore it from the Nextcloud trash bin.',
		])
	})

	// spec: DELETE-007.2
	it('says nothing is in an empty folder and uses the singular for one', () => {
		expect(contentsLines(EMPTY)).toEqual(['Nothing in it', 'You can restore it from the Nextcloud trash bin.'])
		expect(contentsLines({ ...EMPTY, photos: 1, sidecars: 1, others: 1, subfolders: 1, bytes: 3 * MIB, picked: 1 })[0]).toBe(`1 photo · 1 XMP sidecar · 1 other file · 1 subfolder · ${formatFileSize(3 * MIB)}`)
		expect(contentsLines({ ...EMPTY, photos: 1, picked: 1, bytes: 1 })[1]).toBe('1 of them is picked.')
	})

	// spec: DELETE-007.3
	it('names the shares that end', () => {
		expect(contentsLines({ ...EMPTY, shares: 2 })).toContain('Shared 2 times; the shares end.')
		expect(contentsLines({ ...EMPTY, shares: 1 })).toContain('Shared once; the share ends.')
	})
})

describe('the outcome', () => {
	// spec: DELETE-007.4, DELETE-007.6, DELETE-007.7
	it('reads the status and the code of the answer', () => {
		expect(outcomeOf(200, { result: 'trashed' })).toEqual({ outcome: 'trashed', stayed: [] })
		expect(outcomeOf(207, { result: 'partial', stayed: ['/Photos/Trip/a.txt', 7] })).toEqual({ outcome: 'partial', stayed: ['/Photos/Trip/a.txt'] })
		expect(outcomeOf(403, { error: 'protected' })).toEqual({ outcome: 'protected', stayed: [] })
		expect(outcomeOf(409, { error: 'sharedWithYou' })).toEqual({ outcome: 'sharedWithYou', stayed: [] })
		expect(outcomeOf(409, { error: 'somethingNew' })).toEqual({ outcome: 'failed', stayed: [] })
		expect(outcomeOf(500, 'not json')).toEqual({ outcome: 'failed', stayed: [] })
	})

	// spec: DELETE-007.4, DELETE-007.6, DELETE-007.7
	it('words every outcome with the folder\'s name', () => {
		expect(outcomeText('trashed', 'Trip', 0)).toBe('Moved Trip to trash')
		expect(outcomeText('partial', 'Trip', 3)).toBe('Moved part of Trip to trash; 3 files stayed')
		expect(outcomeText('partial', 'Trip', 1)).toBe('Moved part of Trip to trash; 1 file stayed')
		expect(outcomeText('protected', 'Trip', 0)).toBe('Moving to trash is switched off by your admin')
		expect(outcomeText('notPermitted', 'Trip', 0)).toBe('You may not delete Trip')
		expect(outcomeText('libraryRoot', 'Trip', 0)).toBe('Trip is a library root or holds one; it stays')
		expect(outcomeText('sharedWithYou', 'Trip', 0)).toBe('Trip is shared with you; only its owner can delete it')
		expect(outcomeText('noTrashBin', 'Trip', 0)).toBe('The trash bin would not keep Trip, so it stays')
		expect(outcomeText('locked', 'Trip', 0)).toBe('Trip is in use; try again later')
		expect(outcomeText('notFound', 'Trip', 0)).toBe('Trip is no longer there')
		expect(outcomeText('failed', 'Trip', 0)).toBe('Could not move Trip to trash')
	})

	// spec: DELETE-007.5
	it('reads the restore\'s answer', () => {
		expect(restoreCodeOf(200, { result: 'restored' })).toBe('restored')
		expect(restoreCodeOf(409, { error: 'conflict' })).toBe('conflict')
		expect(restoreCodeOf(500, null)).toBe('failed')
	})

	// spec: DELETE-007.5
	it('words the restore', () => {
		expect(restoreText('restored', 'Trip')).toBe('Restored Trip')
		expect(restoreText('conflict', 'Trip')).toBe('A folder Trip is in its place again; restore it in the trash bin')
		expect(restoreText('notInTrash', 'Trip')).toBe('Could not restore Trip; restore it in the trash bin')
	})
})
