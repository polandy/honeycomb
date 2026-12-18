// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { FOLDER_KIND, tripFolderText, tripName, tripNameProblem, tripTag } from '../../../src/selection-folders/trip-tag.ts'

describe('tripName', () => {
	// spec: SELFOLDERS-003.9
	it('takes the trip from the folder name without the selection word and the running number', () => {
		expect(tripName('selektion-trip-a-2010')).toBe('trip-a-2010')
		expect(tripName('Selektion_03_Rom 2015')).toBe('Rom 2015')
		expect(tripName('Auswahl Norwegen')).toBe('Norwegen')
		expect(tripName('SELECTION - 12-Asia')).toBe('Asia')
	})

	// spec: SELFOLDERS-003.9
	it('keeps a name without a selection word, and the whole name when nothing would be left', () => {
		expect(tripName('best-of-2014')).toBe('best-of-2014')
		expect(tripName('2010-trip')).toBe('2010-trip')
		expect(tripName('selektion')).toBe('selektion')
		expect(tripName('Selektion-07')).toBe('07')
	})

	// spec: SELFOLDERS-003.9
	it('takes the trip of a slideshow folder without its slideshow word, with or without a separator inside it', () => {
		expect(tripName('Diashow Rom 2015')).toBe('Rom 2015')
		expect(tripName('diashow-trip-a')).toBe('trip-a')
		expect(tripName('Slide_Show 02 Kreta')).toBe('Kreta')
		expect(tripName('DIA-SHOW_Sizilien')).toBe('Sizilien')
		expect(tripName('slide show')).toBe('slide show')
		expect(tripName('Slideshow')).toBe('Slideshow')
		expect(tripName('Rom diashow')).toBe('Rom diashow')
		expect(tripName('dia--show x')).toBe('dia--show x')
	})

	// spec: SELFOLDERS-003.9, SELFOLDERS-003.13
	it('builds the tag under Selektion for a selection folder and under Diashow for a slideshow folder', () => {
		expect(tripTag('trip-a-2010', FOLDER_KIND.SELECTION)).toBe('Selektion/trip-a-2010')
		expect(tripTag(' Rom 2015 ', FOLDER_KIND.SLIDESHOW)).toBe('Diashow/Rom 2015')
	})
})

describe('tripNameProblem', () => {
	// spec: SELFOLDERS-003.10
	it('accepts a single tag name and refuses a slash, a bar or only spaces', () => {
		expect(tripNameProblem('Asia 2009')).toBeNull()
		expect(tripNameProblem('Asia/2009')).toBe('slash')
		expect(tripNameProblem('Asia|2009')).toBe('bar')
		expect(tripNameProblem('   ')).toBe('empty')
		expect(tripNameProblem('')).toBe('empty')
	})
})

describe('tripFolderText', () => {
	// spec: SELFOLDERS-003.4
	it('names the folders of the originals, the first and the last when more than two', () => {
		expect(tripFolderText(['/P/06-city-f/a.jpg', '/P/01-city-a/b.jpg', '/P/03-city-c/c.jpg', '/P/01-city-a/d.jpg'])).toBe('01-city-a … 06-city-f')
		expect(tripFolderText(['/P/b/a.jpg', '/P/a/b.jpg'])).toBe('a, b')
		expect(tripFolderText(['/P/trip-a-2010/a.jpg'])).toBe('trip-a-2010')
		expect(tripFolderText(['/a.jpg'])).toBe('/')
		expect(tripFolderText([])).toBeNull()
	})
})
