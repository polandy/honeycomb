// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNames } from '../../../src/selection-folders/taken-names.ts'
import type { MovePhoto } from '../../../src/selection-folders/trip-move-plan.ts'

import { describe, expect, it } from 'vitest'
import { previewOf } from '../../../src/selection-folders/preview-model.ts'
import { scannedNames, takenCount, useTakenNames } from '../../../src/selection-folders/taken-names.ts'
import { latest, scannedFolder } from './selection-folders-fixtures.ts'

/** A photo `leadId` that wants the names in `/Trips`. */
const photo = (leadId: number, ...names: string[]): MovePhoto => ({ folderId: 100, leadId, path: `/sel/${leadId}.jpg`, files: names.map((name, at) => ({ fileId: leadId * 10 + at, etag: 'e', path: `/Trips/${name}` })), from: names.map((name) => `/sel/${name}`) })

describe('scannedNames', () => {
	// spec: SELFOLDERS-006.14
	it('holds the originals of the copies and those the tag runs named', () => {
		const names = scannedNames(previewOf({ ...latest(), folders: [scannedFolder({ originals: ['/Photos/09-gone/IMG_9.jpg'] })] }).folders)

		expect(names).toEqual(new Set(['/Photos/09-gone/IMG_9.jpg', '/Photos/01-city-a/IMG_3107.jpg', '/Photos/02-city-b/IMG_3111.jpg', '/Photos/02-city-b/IMG_3355.jpg', '/Photos/03-city-c/IMG_3410.dng']))
	})
})

describe('takenCount', () => {
	// spec: SELFOLDERS-006.14
	it('counts a photo once when any of its files meets a taken name', () => {
		const names = new Set(['/Trips/a.jpg', '/Trips/a.jpg.xmp', '/Trips/b.jpg.xmp', '/Other/c.jpg'])

		expect(takenCount([photo(1, 'a.jpg', 'a.jpg.xmp'), photo(2, 'b.jpg', 'b.jpg.xmp'), photo(3, 'c.jpg')], names)).toBe(2)
		expect(takenCount([], names)).toBe(0)
	})

	// spec: SELFOLDERS-006.14
	it('counts the second of two photos that want one name, but none behind a photo that stays', () => {
		expect(takenCount([photo(1, 'a.jpg'), photo(2, 'a.jpg')], new Set())).toBe(1)
		expect(takenCount([photo(1, 'a.jpg', 'a.xmp'), photo(2, 'a.xmp')], new Set(['/Trips/a.jpg']))).toBe(1)
	})
})

describe('useTakenNames', () => {
	// spec: SELFOLDERS-006.14
	it('checks each target folder once and then knows its names', async () => {
		const asked: string[] = []
		const names = useTakenNames(async (folder) => {
			asked.push(folder)
			return { names: [`${folder}/a.jpg`], complete: true }
		}, () => {})

		const reading = names.read(['/Trips', '/Trips', '/Other'])
		expect(names.state.value).toBe('checking')
		await reading

		expect(names.state.value).toBe('known')
		expect(asked).toEqual(['/Trips', '/Other'])
		expect(names.listed.value).toEqual(new Set(['/Trips/a.jpg', '/Other/a.jpg']))
	})

	// spec: SELFOLDERS-006.14
	it('keeps the names of the folders it could read and says when one could not be read', async () => {
		const failure = new Error('403')
		const errors: unknown[] = []
		const names = useTakenNames(async (folder) => (folder === '/Other' ? Promise.reject(failure) : { names: [`${folder}/a.jpg`], complete: true }), (error) => errors.push(error))

		await names.read(['/Trips', '/Other'])

		expect(names.state.value).toBe('unknown')
		expect(names.listed.value).toEqual(new Set(['/Trips/a.jpg']))
		expect(errors).toEqual([failure])
	})

	// spec: SELFOLDERS-006.14
	it('does not claim to know the names of a folder whose listing was cut short, but keeps those it got', async () => {
		const errors: unknown[] = []
		const names = useTakenNames(async (folder) => ({ names: [`${folder}/a.jpg`], complete: folder !== '/Huge' }), (error) => errors.push(error))

		await names.read(['/Trips', '/Huge'])

		expect(names.state.value).toBe('unknown')
		expect(names.listed.value).toEqual(new Set(['/Trips/a.jpg', '/Huge/a.jpg']))
		expect(errors).toEqual([])
	})

	// spec: SELFOLDERS-006.14
	it('ignores the late answer for a target the user has changed', async () => {
		const answers = new Map<string, (names: FolderNames) => void>()
		const names = useTakenNames((folder) => new Promise((resolve) => answers.set(folder, resolve)), () => {})

		const first = names.read(['/Old'])
		const second = names.read(['/New'])
		answers.get('/New')!({ names: ['/New/a.jpg'], complete: true })
		await second
		answers.get('/Old')!({ names: ['/Old/a.jpg'], complete: true })
		await first

		expect(names.state.value).toBe('known')
		expect(names.listed.value).toEqual(new Set(['/New/a.jpg']))
	})
})
