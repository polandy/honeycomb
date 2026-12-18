// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { useEmptyFolders } from '../../../src/duplicates/empty-folders.ts'

const KEY = 'abcdefgh12345678'
const folder = { folderId: 7, path: 'Photos/Backup' }
const refusal = (code: string) => Object.assign(new Error(code), { response: { data: { error: code } } })

describe('useEmptyFolders', () => {
	// spec: DUPLICATES-006.20
	it('drops a folder that got a file since the check and says so', async () => {
		const folders = useEmptyFolders({ emptyFolders: async () => [folder], trashFolder: async () => Promise.reject(refusal('notEmpty')) })
		await folders.load(KEY)

		await folders.remove(folder)

		expect(folders.folders.value).toEqual([])
		expect(folders.outcome.value).toEqual({ folder, result: 'notEmpty' })
	})

	// spec: DUPLICATES-006.21
	it('keeps the folder offered when the move failed otherwise', async () => {
		const folders = useEmptyFolders({ emptyFolders: async () => [folder], trashFolder: async () => Promise.reject(new Error('offline')) })
		await folders.load(KEY)

		await folders.remove(folder)

		expect(folders.folders.value).toEqual([folder])
		expect(folders.outcome.value).toEqual({ folder, result: 'failed' })
	})

	// spec: DUPLICATES-006.20
	it('offers nothing without a run, after a failed read, or after clear, and removes nothing then', async () => {
		const calls: string[] = []
		const folders = useEmptyFolders({
			emptyFolders: async () => Promise.reject(new Error('offline')),
			trashFolder: async () => {
				calls.push('trash')
			},
		})
		await folders.load(KEY)
		expect(folders.folders.value).toEqual([])

		await folders.load(null)
		await folders.remove(folder)
		expect(calls).toEqual([])

		const loaded = useEmptyFolders({ emptyFolders: async () => [folder], trashFolder: async () => {} })
		await loaded.load(KEY)
		loaded.clear()
		expect(loaded.folders.value).toEqual([])
	})
})
