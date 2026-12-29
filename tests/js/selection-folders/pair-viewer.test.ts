// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { PairingSettings } from '../../../src/logic/pairing.ts'
import type { CopyVerdict } from '../../../src/selection-folders/copy-class.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS, SEPARATE_SUBFOLDERS } from '../../../src/logic/pairing.ts'
import { usePairViewer, VIEWED } from '../../../src/selection-folders/pair-viewer.ts'
import { previewOf } from '../../../src/selection-folders/preview-model.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { copyFacts, latest, member } from './selection-folders-fixtures.ts'

/** The verdict of a copy of the fixture scan, or of the scan with only `copy`. */
function verdict(copyId: number, copy = latest().copies.find((each) => each.fileId === copyId)!): CopyVerdict {
	const scan = latest()
	return previewOf({ ...scan, copies: [copy] }).folders.flatMap((folder) => folder.verdicts)[0]!
}

/** A viewer over a server that knows `entries`, keeping what was asked and said. */
function viewerOf(entries: readonly ListingEntry[], photos?: (ids: readonly number[]) => Promise<ListingEntry[]>, pairing = DEFAULT_PAIRING_SETTINGS) {
	const asked: number[][] = []
	const errors: string[] = []
	const logged: unknown[] = []
	const viewer = usePairViewer({
		photos: photos ?? (async (ids) => {
			asked.push([...ids])
			return entries.filter((entry) => ids.includes(entry.fileId as number))
		}),
		pairing: () => pairing,
		showError: (text) => errors.push(text),
		log: (error) => logged.push(error),
	})
	return { viewer, asked, errors, logged }
}

const SEPARATE: PairingSettings = { ...DEFAULT_PAIRING_SETTINGS, folderMode: { kind: SEPARATE_SUBFOLDERS, rawSubfolder: 'RAW', renderedSubfolder: 'JPEG' } }
const COPY = listingEntry(1, '/Photos/selektion-trip-a-2010/016-IMG_3107.jpg')
const ORIGINAL = listingEntry(10, '/Photos/01-city-a/IMG_3107.jpg')
/** What the viewer shows, as its kind and the file ids of each picture. */
function shownOf(viewer: ReturnType<typeof usePairViewer>) {
	const shown = viewer.shown.value
	if (shown === null) {
		return null
	}
	const pictures = shown.kind === VIEWED.COMPARE ? shown.pictures : [shown.picture]
	return [shown.kind, ...pictures.map((picture) => [picture.rendered?.fileId ?? null, picture.raw?.fileId ?? null, picture.sidecars.map((sidecar) => sidecar.fileId)])]
}

describe('a pair opened from the preview', () => {
	// spec: SELFOLDERS-003.6
	it('asks for the files of the copy and its original and compares the copy as A', async () => {
		const sidecar = listingEntry(21, '/Photos/01-city-a/IMG_3107.jpg.xmp', { mime: 'application/octet-stream' })
		const facts = copyFacts({ originals: [{ members: [member(10, ORIGINAL.path, 'same')], sidecars: [{ fileId: 21, etag: 's' }] } as never] })
		const { viewer, asked } = viewerOf([ORIGINAL, COPY, sidecar])

		await viewer.open(verdict(1, facts))

		expect(asked).toEqual([[1, 10, 21]])
		expect(shownOf(viewer)).toEqual([VIEWED.COMPARE, [1, null, []], [10, null, [21]]])
	})

	// spec: SELFOLDERS-003.6
	it('swaps A and B and closes', async () => {
		const { viewer } = viewerOf([COPY, ORIGINAL])
		await viewer.open(verdict(1))

		viewer.swap()
		expect(shownOf(viewer)).toEqual([VIEWED.COMPARE, [10, null, []], [1, null, []]])
		viewer.close()
		expect(viewer.shown.value).toBeNull()
	})

	// spec: SELFOLDERS-003.6
	it.each([
		['without an original', copyFacts({ originals: [], rule: null })],
		['marked not a copy', copyFacts({ notACopy: true })],
	])('opens a copy %s alone in the loupe', async (_name, facts) => {
		const { viewer, asked } = viewerOf([COPY, ORIGINAL])

		await viewer.open(verdict(1, facts))

		expect(asked).toEqual([[1]])
		expect(shownOf(viewer)).toEqual([VIEWED.LOUPE, [1, null, []]])
	})

	// spec: SELFOLDERS-003.14
	it.each([
		['the original', [COPY], 'IMG_3107.jpg'],
		['the copy', [ORIGINAL], '016-IMG_3107.jpg'],
		['both', [], '016-IMG_3107.jpg'],
	])('opens nothing and names the file when %s is missing from the answer', async (_name, entries, missing) => {
		const { viewer, errors } = viewerOf(entries)

		await viewer.open(verdict(1))

		expect(viewer.shown.value).toBeNull()
		expect(errors).toEqual([`${missing} is gone, or you cannot read it. Scan again to update the list.`])
	})

	// spec: SELFOLDERS-003.14
	it('says so and logs when the request fails', async () => {
		const failure = new Error('offline')
		const { viewer, errors, logged } = viewerOf([], async () => Promise.reject(failure))

		await viewer.open(verdict(1))

		expect(viewer.shown.value).toBeNull()
		expect(errors).toEqual(['The photos could not be opened. Try again.'])
		expect(logged).toEqual([failure])
	})

	// spec: SELFOLDERS-003.14
	it('drops the answer of a pair the user left or replaced meanwhile', async () => {
		const answers: ((entries: ListingEntry[]) => void)[] = []
		const { viewer, errors } = viewerOf([], () => new Promise((resolve) => answers.push(resolve)))
		const left = viewer.open(verdict(1))
		viewer.close()
		answers[0]!([COPY, ORIGINAL])
		await left
		expect(viewer.shown.value).toBeNull()

		const first = viewer.open(verdict(1))
		const second = viewer.open(verdict(1, copyFacts({ fileId: 2, originals: [], rule: null })))
		answers[2]!([COPY])
		answers[1]!([])
		await Promise.all([first, second])
		expect(shownOf(viewer)).toEqual([VIEWED.LOUPE, [1, null, []]])
		expect(errors).toEqual([])
	})

	// spec: SELFOLDERS-003.6
	it.each([
		['the same folder', DEFAULT_PAIRING_SETTINGS, '/Photos/01/IMG_1.jpg', '/Photos/01/IMG_1.dng'],
		['separate subfolders', SEPARATE, '/Photos/01/JPEG/IMG_1.jpg', '/Photos/01/RAW/IMG_1.dng'],
	])('keeps a RAW and JPEG original in %s one picture', async (_name, pairing, jpeg, raw) => {
		const facts = copyFacts({ originals: [{ members: [member(10, jpeg, 'same'), member(11, raw, 'r', true)] }] })
		const { viewer } = viewerOf([COPY, listingEntry(10, jpeg), listingEntry(11, raw, { mime: 'image/x-dcraw' })], undefined, pairing)

		await viewer.open(verdict(1, facts))

		expect(shownOf(viewer)).toEqual([VIEWED.COMPARE, [1, null, []], [10, 11, []]])
	})

	// spec: SELFOLDERS-003.6, SELFOLDERS-003.14
	it('compares a RAW-only original and leaves a missing sidecar out', async () => {
		const facts = copyFacts({ originals: [{ members: [member(13, '/Photos/03/IMG_3410.dng', 'raw', true)], sidecars: [{ fileId: 31, etag: 's' }] } as never] })
		const { viewer, errors } = viewerOf([COPY, listingEntry(13, '/Photos/03/IMG_3410.dng', { mime: 'image/x-dcraw' })])

		await viewer.open(verdict(1, facts))

		expect([shownOf(viewer), errors]).toEqual([[VIEWED.COMPARE, [1, null, []], [null, 13, []]], []])
	})

	// spec: SELFOLDERS-003.14
	it('does not call an answered file gone when the settings no longer list its type', async () => {
		const { viewer, errors } = viewerOf([COPY, ORIGINAL], undefined, { ...DEFAULT_PAIRING_SETTINGS, renderedExtensions: ['png'] })

		await viewer.open(verdict(1))

		expect(errors).toEqual(['016-IMG_3107.jpg is not a photo type in your settings. Check the file extensions in Settings.'])
	})

	// spec: SELFOLDERS-003.16
	it('says which pair is opening, asks once for a repeated press and drops the answer when the page moved on', async () => {
		const answers: ((entries: ListingEntry[]) => void)[] = []
		const { viewer, errors } = viewerOf([], () => new Promise((resolve) => answers.push(resolve)))

		const first = viewer.open(verdict(1))
		await viewer.open(verdict(1))
		expect([viewer.opening.value, answers.length]).toEqual([1, 1])

		viewer.drop()
		expect(viewer.opening.value).toBeNull()
		answers[0]!([COPY, ORIGINAL])
		await first
		expect([viewer.shown.value, errors]).toEqual([null, []])
	})
})
