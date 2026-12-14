// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LatestScan, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { describe, expect, it } from 'vitest'
import { previewOf, withFolder, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { movePlan, tripFolderOf, withFreshEtags } from '../../../src/selection-folders/trip-move-plan.ts'
import { copyFacts, latest, member, scannedFolder } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'
const SEL = '/Photos/Auswahl 2011'
const SELECTION_ONLY = [5, 6, 66]

/** A run that tagged the files. */
function run(fileIds: readonly number[], removed: readonly number[] = []): TagRun {
	return {
		runId: 'run1',
		folders: [100, 200],
		startedAt: 1,
		entries: fileIds.map((fileId) => ({ folderId: SELECTION_ONLY.includes(fileId) ? 200 : 100, fileId, tags: [TAG], action: 'tagged', recordedAt: 2, removedAt: removed.includes(fileId) ? 3 : null })),
	}
}

/** The scan with etags and a second selection-only photo (RAW and JPEG, with a sidecar) in folder 200. */
function scan(): LatestScan {
	const base = latest()
	const own = (fileId: number, name: string, raw = false) => ({ ...member(fileId, `${SEL}/${name}`, `h${fileId}`, raw), etag: `e${fileId}` })
	return {
		...base,
		folders: base.folders.map((folder) => (folder.folderId === 200 ? { ...folder, originals: ['/Trips/2009 Asia/01-city-a/IMG_1.jpg', '/Trips/2009 Asia/06-city-f/IMG_2.jpg'] } : folder)),
		copies: [
			...base.copies.filter((copy) => copy.fileId !== 5).map((copy) => ({ ...copy, members: copy.members.map((one) => ({ ...one, etag: `e${one.fileId}` })) })),
			copyFacts({ fileId: 5, folderId: 200, members: [own(5, 'IMG_9.jpg')], sidecars: [{ fileId: 55, etag: 'e55', path: `${SEL}/IMG_9.jpg.xmp` }], rule: null, originals: [] }),
			copyFacts({ fileId: 6, folderId: 200, members: [own(6, 'IMG_10.jpg'), own(66, 'IMG_10.dng', true)], rule: null, originals: [] }),
		],
	}
}

const folders = (changes?: (latest: LatestScan) => LatestScan) => previewOf((changes ?? ((one) => one))(scan())).folders

describe('tripFolderOf', () => {
	// spec: SELFOLDERS-006.3
	it('is the deepest folder that holds every original', () => {
		expect(tripFolderOf(['/Trips/2009 Asia/01-city-a/IMG_1.jpg', '/Trips/2009 Asia/06-city-f/IMG_2.jpg'])).toBe('/Trips/2009 Asia')
		expect(tripFolderOf(['/Trips/2009 Asia/01-city-a/IMG_1.jpg', '/Trips/2009 Asia/01-city-a/IMG_2.jpg'])).toBe('/Trips/2009 Asia/01-city-a')
		expect(tripFolderOf(['/Trips/2009 Asia/IMG_1.jpg'])).toBe('/Trips/2009 Asia')
	})

	// spec: SELFOLDERS-006.3
	it('compares whole folder names, never a text prefix', () => {
		expect(tripFolderOf(['/Trips/2009 Asia/a/IMG_1.jpg', '/Trips/2009 Asia 2/b/IMG_2.jpg'])).toBe('/Trips')
	})

	// spec: SELFOLDERS-006.3
	it('is none without an original and none when the originals share no folder but the root', () => {
		expect(tripFolderOf([])).toBeNull()
		expect(tripFolderOf(['/Trips/IMG_1.jpg', '/Other/IMG_2.jpg'])).toBeNull()
		expect(tripFolderOf(['/IMG_1.jpg'])).toBeNull()
	})
})

describe('movePlan', () => {
	// spec: SELFOLDERS-006.2, SELFOLDERS-006.4
	it('offers the tagged selection-only photos of a resolved folder with all their files and their target paths', () => {
		const plan = movePlan(folders(), run([5, 6]), new Set([200]))

		expect(plan.lines).toEqual([{ folderId: 200, name: 'Auswahl 2011', count: 2, target: '/Trips/2009 Asia' }])
		expect(plan.photos).toEqual([
			{
				folderId: 200,
				leadId: 5,
				path: `${SEL}/IMG_9.jpg`,
				files: [{ fileId: 5, etag: 'e5', path: '/Trips/2009 Asia/IMG_9.jpg' }, { fileId: 55, etag: 'e55', path: '/Trips/2009 Asia/IMG_9.jpg.xmp' }],
				from: [`${SEL}/IMG_9.jpg`, `${SEL}/IMG_9.jpg.xmp`],
			},
			{
				folderId: 200,
				leadId: 6,
				path: `${SEL}/IMG_10.jpg`,
				files: [{ fileId: 6, etag: 'e6', path: '/Trips/2009 Asia/IMG_10.jpg' }, { fileId: 66, etag: 'e66', path: '/Trips/2009 Asia/IMG_10.dng' }],
				from: [`${SEL}/IMG_10.jpg`, `${SEL}/IMG_10.dng`],
			},
		])
		expect(plan.waiting).toBe(0)
	})

	// spec: SELFOLDERS-006.2
	it('offers nothing for a folder step 2 has not ended for', () => {
		const plan = movePlan(folders(), run([5, 6]), new Set())

		expect(plan).toEqual({ lines: [], photos: [], waiting: 0 })
	})

	// spec: SELFOLDERS-006.2
	it('leaves out photos that are not tagged, whose tag was removed, that are excluded or that are another class', () => {
		const plan = movePlan(folders((one) => withPairFlags(one, 6, { excluded: true })), run([5, 6, 1, 2, 3, 4], [5]), new Set([100, 200]))

		expect(plan.photos).toEqual([])
		expect(plan.lines).toEqual([])
	})

	// spec: SELFOLDERS-006.2
	it('takes a copy marked not a copy as selection-only, and leaves out an unticked folder', () => {
		const marked = withPairFlags(scan(), 1, { notACopy: true })
		const ticked = movePlan(previewOf(marked).folders, run([1]), new Set([100]))
		const unticked = movePlan(previewOf(withFolder(marked, 100, { included: false })).folders, run([1]), new Set([100]))

		expect(ticked.photos.map((photo) => photo.leadId)).toEqual([1])
		expect(unticked.photos).toEqual([])
	})

	// spec: SELFOLDERS-006.3
	it('has no target for a folder without a matched original and waits for the choice', () => {
		const none = folders((one) => ({ ...one, folders: one.folders.map((folder) => (folder.folderId === 200 ? scannedFolder({ folderId: 200, path: SEL, name: 'Auswahl 2011' }) : folder)) }))

		const waiting = movePlan(none, run([5, 6]), new Set([200]))
		const chosen = movePlan(none, run([5, 6]), new Set([200]), new Map([[200, '/Trips/Chosen']]))

		expect(waiting.lines).toEqual([{ folderId: 200, name: 'Auswahl 2011', count: 2, target: null }])
		expect(waiting.photos).toEqual([])
		expect(waiting.waiting).toBe(2)
		expect(chosen.lines[0]?.target).toBe('/Trips/Chosen')
		expect(chosen.photos[0]?.files[0]?.path).toBe('/Trips/Chosen/IMG_9.jpg')
	})

	// spec: SELFOLDERS-006.3
	it('lets the chosen folder win over the trip folder', () => {
		const plan = movePlan(folders(), run([5, 6]), new Set([200]), new Map([[200, '/Elsewhere']]))

		expect(plan.lines[0]?.target).toBe('/Elsewhere')
	})

	// spec: SELFOLDERS-006.3
	it('takes the trip folder from the originals of the copies still in the scan too', () => {
		const plan = movePlan(folders((one) => ({ ...one, folders: one.folders.map((folder) => (folder.folderId === 200 ? scannedFolder({ folderId: 200, path: SEL, name: 'Auswahl 2011' }) : folder)), copies: [...one.copies, copyFacts({ fileId: 7, folderId: 200, members: [member(7, `${SEL}/x.jpg`)], originals: [{ members: [member(30, '/Trips/2010 Africa/IMG_7.jpg')] }] })] })), run([5, 6]), new Set([200]))

		expect(plan.lines[0]?.target).toBe('/Trips/2010 Africa')
	})

	// spec: SELFOLDERS-006.4
	it('does not send a photo with a file the scan listed without an etag', () => {
		const plan = movePlan(folders((one) => ({ ...one, copies: one.copies.map((copy) => (copy.fileId === 6 ? { ...copy, members: copy.members.map(({ etag: _etag, ...rest }) => rest) } : copy)) })), run([5, 6]), new Set([200]))

		expect(plan.photos.map((photo) => photo.leadId)).toEqual([5])
		expect(plan.lines[0]?.count).toBe(1)
	})
})

describe('withFreshEtags', () => {
	// spec: SELFOLDERS-006.2
	it('sends the etags of the latest scan, the sidecar included, and keeps a file the scan no longer lists', () => {
		const plan = movePlan(folders(), run(SELECTION_ONLY), new Set([200]), new Map([[200, '/Trips/2009 Asia']]))
		const fresh = scan().copies.map((copy) => ({ ...copy, members: copy.members.map((one) => ({ ...one, etag: `n${one.fileId}` })), sidecars: (copy.sidecars ?? []).map((one) => ({ ...one, etag: `n${one.fileId}` })) }))
		const photos = withFreshEtags(plan.photos, fresh.filter((copy) => copy.fileId !== 6))
		const sent = photos.flatMap((photo) => photo.files.map((file) => [file.fileId, file.etag]))
		expect(sent).toContainEqual([5, 'n5'])
		expect(sent).toContainEqual([55, 'n55'])
		expect(sent).toContainEqual([6, 'e6'])
		expect(photos.map((photo) => photo.files.map((file) => file.path))).toEqual(plan.photos.map((photo) => photo.files.map((file) => file.path)))
	})
})
