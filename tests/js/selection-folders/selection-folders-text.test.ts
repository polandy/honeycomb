// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { classify } from '../../../src/selection-folders/copy-class.ts'
import { kindText, tagIntoText } from '../../../src/selection-folders/selection-folders-kind-text.ts'
import { brokenText } from '../../../src/selection-folders/selection-folders-scan-text.ts'
import { staysText, trashLineTexts } from '../../../src/selection-folders/selection-folders-step-text.ts'
import { chipText, foundText, keptReasonText, legendText, noClassText, pairNamesText, pairNote, progressText, ruleCountsText, scanButtonText, totalsText, trashConfirmTitle, trashEndText, tripProblemText } from '../../../src/selection-folders/selection-folders-text.ts'
import { copyFacts, member } from './selection-folders-fixtures.ts'

describe('the selection-folder texts', () => {
	// spec: SELFOLDERS-004.12
	it('names the tag prefixes of the kinds the confirm tags', () => {
		expect(tagIntoText(['selection'])).toBe('Adds Selektion/<trip> to the XMP of')
		expect(tagIntoText(['slideshow'])).toBe('Adds Diashow/<trip> to the XMP of')
		expect(tagIntoText(['selection', 'slideshow'])).toBe('Adds Selektion/<trip> and Diashow/<trip> to the XMP of')
		expect(tagIntoText([])).toBe('Adds Selektion/<trip> to the XMP of')
	})

	// spec: SELFOLDERS-001.2, SELFOLDERS-003.13
	it('names the two kinds', () => {
		expect([kindText('selection'), kindText('slideshow')]).toEqual(['Selection', 'Slideshow'])
	})

	// spec: SELFOLDERS-001.2, SELFOLDERS-001.4
	it('names the found folders and the scan button in plural forms', () => {
		expect(foundText(24)).toBe('Found by name in your library · 24 folders')
		expect([scanButtonText(1), scanButtonText(23)]).toEqual(['Scan 1 folder', 'Scan 23 folders'])
	})

	// spec: SELFOLDERS-002.14, SELFOLDERS-002.16, SELFOLDERS-002.25, SELFOLDERS-002.38
	it('names the pass with the level it searches, the counts per rule and why a scan does not go on', () => {
		expect([progressText('copies', 1, 9, 1), progressText('library', 0, 9, 1), progressText('library', 4, 12, 2), progressText('library', 0, 20_509, 4), progressText('match', 1240, 2010, 3)]).toEqual(['Reading the copies 1 of 9 photos…', 'Searching beside the selection folders 0 of 9 photos…', 'Searching 1 folder level higher 4 of 12 photos…', 'Searching 3 folder levels higher 0 of 20,509 photos…', 'Matching 1,240 of 2,010 photos…'])
		expect(ruleCountsText({ documentId: 900, contentHash: 300, exif: 40, left: 0 })).toBe('DocumentID 900 · Content hash 300 · EXIF 40 · Left 0')
		expect((['interrupted', 'failed', 'lost'] as const).map((reason) => brokenText(reason, 1240, 2010))).toEqual(['The scan stopped at 1,240 of 2,010 photos.', 'The scan failed at 1,240 of 2,010 photos.', 'The server does not answer. The scan may still run there.'])
	})

	// spec: SELFOLDERS-003.1, SELFOLDERS-003.2
	it('names the totals and only the classes with a copy in the legend', () => {
		expect(totalsText(23, 2010)).toBe('23 folders · 2,010 photos')
		expect(legendText({ identical: 701, 're-encoded': 268, edited: 216, 'dng-only': 240, 'no-original': 585 })).toBe('701 identical, 268 re-encoded, 216 edited, 240 DNG only, 585 no original')
		expect(legendText({ identical: 0, 're-encoded': 0, edited: 3, 'dng-only': 0, 'no-original': 0 })).toBe('3 edited')
	})

	// spec: SELFOLDERS-003.4
	it('names the chips and a chip without pairs', () => {
		expect([chipText('all', 367), chipText('edited', 31), chipText('dng-only', 2), chipText('re-encoded', 1), chipText('identical', 4), chipText('no-original', 5)]).toEqual(['All 367', 'Edited 31', 'DNG only 2', 'Re-encoded 1', 'Identical 4', 'No original 5'])
		expect(noClassText('edited')).toBe('No edited photos in this folder')
	})

	// spec: SELFOLDERS-003.5
	it('notes the rule, resaved, the reason and the counts of a pair', () => {
		const note = (facts: Parameters<typeof copyFacts>[0], counts: { copyCount?: number } = {}) => pairNote({ ...classify(copyFacts(facts)), ...counts })

		expect(note({})).toBe('DocumentID')
		expect(note({ rule: 'content-hash', originals: [{ members: [member(10, '/a/IMG_1.jpg', 'same')] }, { members: [member(11, '/b/IMG_1.jpg', 'same')] }] })).toBe('hash · 2 originals')
		expect(note({ rule: 'exif', members: [member(1, '/s/1.jpg', 'x')], pixels: 'equal' }, { copyCount: 2 })).toBe('resaved · EXIF · 2 copies')
		expect(note({ members: [member(1, '/s/1.jpg', 'x')], pixels: 'differ' })).toBe('pixels differ')
		expect(note({ members: [member(1, '/s/1.jpg', 'x')] })).toBe('could not compare the pixels')
		expect(note({ members: [member(1, '/s/1.jpg', 'x'), member(2, '/s/1.dng', 'y', true)], originals: [{ members: [member(10, '/a/1.jpg', 'x'), member(11, '/a/1.dng', 'z', true)] }] })).toBe('the RAW differs')
		expect(note({ rule: null, originals: [] })).toBe('no match')
		expect(note({ rule: 'exif', originals: [{ members: [member(10, '/a/1.jpg')] }, { members: [member(11, '/b/1.jpg')] }] })).toBe('ambiguous match')
		expect(note({ unreadable: true })).toBe('could not be read')
		expect(note({ notACopy: true })).toBe('marked not a copy')
	})

	// spec: SELFOLDERS-003.5
	it('names a pair by the copy and the original\'s folder and name', () => {
		expect(pairNamesText('/Photos/selektion/016-IMG_3107.jpg', '/Photos/01-city-a/IMG_3107.jpg')).toBe('016-IMG_3107 ↔ 01-city-a/IMG_3107')
		expect(pairNamesText('/Photos/selektion/.hidden', null)).toBe('.hidden')
		expect(pairNamesText('/x/a.jpg', '/IMG.jpg')).toBe('a ↔ IMG')
	})

	// spec: SELFOLDERS-003.10
	it('says why a trip name is refused', () => {
		expect([tripProblemText('empty'), tripProblemText('slash'), tripProblemText('bar')]).toEqual(['Enter a name.', 'A tag name cannot contain "/".', 'A tag name cannot contain "|".'])
	})

	// spec: SELFOLDERS-005.3, SELFOLDERS-005.11
	it('names the trash confirm, every reason a copy stayed and the ends in plural forms', () => {
		expect([trashConfirmTitle(1), trashConfirmTitle(969)]).toEqual(['Move 1 copy to trash?', 'Move 969 copies to trash?'])
		expect(trashLineTexts({ identical: 701, reEncoded: 268, edited: 216, dngOnly: 240, noOriginal: 585, heldBack: 0 })).toEqual({
			moves: ['identical copies 701', 're-encoded copies 268'],
			stays: 'Stay in place: 216 edited exports, 240 copies of DNG-only originals, 585 selection-only photos.',
		})
		expect(staysText({ identical: 0, reEncoded: 0, edited: 1, dngOnly: 0, noOriginal: 2, heldBack: 1 })).toBe('Stay in place: 1 edited export, 0 copies of DNG-only originals, 2 selection-only photos, 1 copy without a checked tag on its original.')
		expect(['originalChanged', 'originalMissing', 'notTagged', 'copyChanged', 'notInScan', 'unsent', 'notMoved'].map(keptReasonText)).toEqual([
			'its original changed since the scan',
			'its original is gone or in a selection folder',
			'its original does not hold the tag',
			'it changed since the scan',
			'it is no longer a copy to trash in the scan',
			'it was not sent',
			'could not be moved',
		])
		expect(trashEndText('done', 969, 969, 4.1 * 1024 ** 3, [])).toBe('Moved 969 photos to trash · 4.1 GB freed')
		expect(trashEndText('partial', 966, 969, 0, ['originalChanged', 'originalChanged', 'originalChanged'])).toBe('Moved 966 photos to trash · kept 3 copies: their original changed since the scan')
		expect(trashEndText('partial', 1, 3, 0, ['originalChanged', 'notTagged'])).toBe('Moved 1 photo to trash · kept 2 copies: see Details')
		expect(trashEndText('stopped', 400, 969, 0, [])).toBe('Stopped: moved 400 of 969 photos to trash')
	})
})
