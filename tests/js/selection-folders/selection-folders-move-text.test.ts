// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { classify } from '../../../src/selection-folders/copy-class.ts'
import { copiesNoteText, emptyConfirmTitle, moveConfirmButton, moveConfirmTitle, moveEndText, moveLineText, moveProgressText, moveReasonText, namesText, resolvedStateText, resolvedTitleText, resultFactsText, selectionOnlyNoteText, stayedReasonText, undoneText } from '../../../src/selection-folders/selection-folders-move-text.ts'
import { latest } from './selection-folders-fixtures.ts'

describe('the move step texts', () => {
	// spec: SELFOLDERS-006.1
	it('names the edited and DNG only copies of the result card in plural forms', () => {
		expect(copiesNoteText(1)).toBe('1 copy is edited or has only a DNG original. You can move it into its trip folder.')
		expect(copiesNoteText(456)).toBe('456 copies are edited or have only a DNG original. You can move them into their trip folders.')
	})

	// spec: SELFOLDERS-006.12
	it('says why each copy stayed', () => {
		const facts = latest().copies

		expect(facts.filter((copy) => copy.fileId === 3 || copy.fileId === 4).map((copy) => stayedReasonText(classify(copy)))).toEqual(['pixels differ', 'the original is only a DNG'])
		expect(stayedReasonText(classify({ ...facts[2]!, pixels: 'not-comparable' }))).toBe('could not compare the pixels')
	})

	// spec: SELFOLDERS-006.14
	it('says how many names are taken, that none is, that it is still checking or that it could not check', () => {
		expect(namesText('checking', 0)).toBe('Checking the names in the trip folders…')
		expect(namesText('known', 0)).toBe('No name is taken in the trip folders.')
		expect(namesText('known', 1)).toBe('1 name is already taken in the trip folders. That photo stays where it is.')
		expect(namesText('known', 12)).toBe('12 names are already taken in the trip folders. Those photos stay where they are.')
		expect(namesText('unknown', 0)).toBe('Could not check the names in the trip folders. A photo whose name is taken stays where it is.')
		expect(namesText('unknown', 2)).toBe('At least 2 names are already taken in the trip folders. Those photos stay where they are.')
	})

	// spec: SELFOLDERS-006.1
	it('names the result card in plural forms', () => {
		expect(resolvedTitleText(1)).toBe('Resolved 1 folder')
		expect(resolvedTitleText(23)).toBe('Resolved 23 folders')
		expect(resultFactsText(2010, 969, 1041)).toBe('Tagged 2,010 photos · moved 969 copies to trash · 1,041 stayed')
		expect(resultFactsText(1, 1, 0)).toBe('Tagged 1 photo · moved 1 copy to trash · 0 stayed')
		expect(selectionOnlyNoteText(585)).toBe('585 photos exist only in selection folders. They are tagged and safe where they are. Move them next to the trip\'s other photos?')
		expect(selectionOnlyNoteText(1)).toContain('1 photo exists only')
	})

	// spec: SELFOLDERS-006.3, SELFOLDERS-006.4
	it('names the confirm, a line with its target and the progress', () => {
		expect(moveConfirmTitle(585)).toBe('Move 585 photos into their trip folders?')
		expect(moveConfirmButton(1)).toBe('Move 1 photo')
		expect(moveLineText(96, '/Trips/2009 Asia')).toBe('96 into Trips/2009 Asia')
		expect(moveProgressText(12, 585)).toBe('Moving 12 of 585 photos…')
	})

	// spec: SELFOLDERS-006.4, SELFOLDERS-006.5
	it('names every end, every reason a photo stayed and what Undo did', () => {
		expect(moveEndText('done', 585, 585)).toBe('Moved 585 photos into their trip folders')
		expect(moveEndText('partial', 580, 585)).toBe('Moved 580 of 585 photos into their trip folders · 5 stayed')
		expect(moveEndText('stopped', 200, 585)).toBe('Stopped: moved 200 of 585 photos')
		expect([moveReasonText('nameTaken'), moveReasonText('unsent'), moveReasonText('failed')]).toEqual(['name taken', 'it was not sent', 'could not be moved'])
		expect(undoneText(3, 0)).toBe('Moved 3 photos back')
		expect(undoneText(2, 1)).toBe('Moved 2 of 3 photos back · 1 stayed')
	})

	// spec: SELFOLDERS-006.6, SELFOLDERS-006.8
	it('names a resolved folder by its date in UTC and the empty folder confirm', () => {
		expect(resolvedStateText(1_765_700_000, 3)).toBe('Resolved 2025-12-14 · 3 left in folder')
		expect(emptyConfirmTitle('selektion-trip-a-2010')).toBe('Move the empty folder selektion-trip-a-2010 to trash?')
	})
})
