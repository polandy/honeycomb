// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LatestScan } from '../../../src/selection-folders/selection-folders-api.ts'
import type { TagRun } from '../../../src/selection-folders/tag-run-api.ts'

import { describe, expect, it } from 'vitest'
import { previewOf, withFolder, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { movePlan, offeredCounts, tripFolderOf, withFreshEtags } from '../../../src/selection-folders/trip-move-plan.ts'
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

		expect(plan.lines).toEqual([{ folderId: 200, path: SEL, count: 2, most: 2, target: '/Trips/2009 Asia', copies: [] }])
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
	it('leaves out photos that are not tagged, whose tag was removed, that are excluded or that step 2 trashes', () => {
		const plan = movePlan(folders((one) => withPairFlags(one, 6, { excluded: true })), run([5, 6, 1, 2, 10, 11], [5]), new Set([100, 200]))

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

		expect(waiting.lines).toEqual([{ folderId: 200, path: SEL, count: 2, most: 2, target: null, copies: [] }])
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

describe('movePlan with edited and DNG only copies', () => {
	const DONE = new Set([100, 200])
	/** Step 1 tags an edited copy itself (3) and the original of a DNG only copy (13). */
	const TAGGED = [5, 6, 3, 13]
	const EDITED = '/Photos/selektion-trip-a-2010/018-IMG_3355.jpg'
	const withSidecar = () => folders((one) => ({ ...one, copies: one.copies.map((copy) => (copy.fileId === 3 ? { ...copy, sidecars: [{ fileId: 33, etag: 'e33', path: `${EDITED}.xmp` }] } : copy)) }))
	const leads = (plan: ReturnType<typeof movePlan>) => plan.photos.map((photo) => photo.leadId)

	// spec: SELFOLDERS-006.12
	it('holds every edited and DNG only copy with its sidecars at the start, ticked', () => {
		const plan = movePlan(withSidecar(), run(TAGGED), DONE)

		expect(leads(plan)).toEqual([3, 4, 5, 6])
		expect(plan.photos[0]).toEqual({
			folderId: 100,
			leadId: 3,
			path: EDITED,
			files: [{ fileId: 3, etag: 'e3', path: '/Photos/018-IMG_3355.jpg' }, { fileId: 33, etag: 'e33', path: '/Photos/018-IMG_3355.jpg.xmp' }],
			from: [EDITED, `${EDITED}.xmp`],
		})
		expect(plan.lines.map(({ folderId, count, most, target }) => ({ folderId, count, most, target }))).toEqual([
			{ folderId: 100, count: 2, most: 2, target: '/Photos' },
			{ folderId: 200, count: 2, most: 2, target: '/Trips/2009 Asia' },
		])
		expect(plan.lines[0]!.copies.map(({ leadId, ticked, verdict }) => [leadId, ticked, verdict.copyClass])).toEqual([[3, true, 'edited'], [4, true, 'dng-only']])
	})

	// spec: SELFOLDERS-006.13
	it('sends only the photos without an original with every tick taken out, and still lists the copies', () => {
		const plan = movePlan(folders(), run(TAGGED), DONE, new Map(), new Set([3, 4]))
		const without = movePlan(folders(), run([5, 6]), DONE)

		expect(plan.photos).toEqual(without.photos)
		expect(plan.waiting).toBe(without.waiting)
		expect(plan.lines[1]).toEqual(without.lines[0])
		expect(plan.lines[0]).toMatchObject({ folderId: 100, count: 0, most: 2 })
		expect(plan.lines[0]!.copies.map((copy) => copy.ticked)).toEqual([false, false])
	})

	// spec: SELFOLDERS-006.13
	it('leaves out exactly the photo whose tick is taken out', () => {
		const plan = movePlan(folders(), run(TAGGED), DONE, new Map(), new Set([3]))

		expect(leads(plan)).toEqual([4, 5, 6])
		expect(plan.lines[0]!.count).toBe(1)
	})

	// spec: SELFOLDERS-006.12
	it('never offers a copy that is excluded, untagged or in a folder step 2 has not ended for', () => {
		const excluded = movePlan(folders((one) => withPairFlags(one, 3, { excluded: true })), run(TAGGED), DONE)
		const untagged = movePlan(folders(), run([12, 4, 13], [13]), DONE)
		const waiting = movePlan(folders(), run(TAGGED), new Set([200]))

		expect(leads(excluded)).toEqual([4, 5, 6])
		expect(excluded.lines[0]!.copies.map((copy) => copy.leadId)).toEqual([4])
		expect(untagged).toEqual({ lines: [], photos: [], waiting: 0 })
		expect(waiting.lines.map((line) => line.folderId)).toEqual([200])
	})

	// spec: SELFOLDERS-006.12
	it('offers no copy with a file the scan listed without an etag', () => {
		const plan = movePlan(folders((one) => ({ ...one, copies: one.copies.map((copy) => (copy.fileId === 3 ? { ...copy, members: copy.members.map(({ etag: _etag, ...rest }) => rest) } : copy)) })), run(TAGGED), DONE)

		expect(plan.lines[0]!.copies.map((copy) => copy.leadId)).toEqual([4])
	})

	// spec: SELFOLDERS-006.1
	it('counts the photos without an original apart from the edited and DNG only copies', () => {
		expect(offeredCounts(folders(), run(TAGGED), DONE)).toEqual({ selectionOnly: 2, copies: 2 })
		expect(offeredCounts(folders(), run(TAGGED), new Set())).toEqual({ selectionOnly: 0, copies: 0 })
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
