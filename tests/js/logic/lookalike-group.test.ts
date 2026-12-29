// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { ALL_SCOPE, closenessOf, GROUP_PAGE, inScope, moreCount, otherCopies, parseScopeChoice, readLookalikeGroup, scopeChoiceValue } from '../../../src/logic/lookalike-group.ts'
import { listStep } from '../../../src/logic/roving-keys.ts'
import { closenessText, offsetText, scopeChipText, similarLine, similarMarks } from '../../../src/loupe/lookalike-group-text.ts'

const FILE = { fileId: 12, name: 'IMG_1.jpg', size: 10, etag: 'e12', role: 'rendered' }
const COPY = { lead: 12, folder: 'Photos/Trip', files: [FILE], width: null, height: null, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: null, colourLabel: null, tags: [], locked: false, kept: null, kind: 'trip' }
const GROUP = { id: 'g', tier: 'exact', status: 'clear', reason: null, keeper: 0, rule: 'pair', savedBytes: 10, copies: [COPY, { ...COPY, lead: 13, files: [{ ...FILE, fileId: 13 }], kind: 'backup' }] }
const SIMILAR = { fileId: 20, name: 'IMG_2.jpg', folder: 'Photos/Trip', bits: 3, offset: 4, series: true, kind: 'trip', locked: false, done: false, part: 'own', etag: 'e20', members: [20, 21] }
const ANSWER = { fileId: 12, lead: 12, copies: GROUP, notChecked: 0, similar: [SIMILAR], notCompared: 2, unreadable: 1, scope: { own: { folders: 1, photos: 5 }, siblings: { folders: 2, photos: 9 }, parent: { folders: 1, photos: 3 } } }

describe('readLookalikeGroup', () => {
	// spec: LOUPE-005.7
	it('reads the whole answer of the look-up', () => {
		expect(readLookalikeGroup(ANSWER)).toEqual({ lead: 12, copies: { ...GROUP, copies: GROUP.copies.map((each) => ({ ...each, folderId: null })) }, similar: [SIMILAR], notCompared: 2, unhashedFolders: [], unreadable: 1, scope: ANSWER.scope })
	})

	// spec: LOUPE-005.26
	it('reads the folders to compare and drops anything that is no path', () => {
		expect(readLookalikeGroup({ ...ANSWER, unhashedFolders: ['/Photos/a', 3] })?.unhashedFolders).toEqual(['/Photos/a'])
		expect(readLookalikeGroup({ ...ANSWER, unhashedFolders: 'x' })?.unhashedFolders).toEqual([])
	})

	// spec: LOUPE-005.7
	// spec: LOUPE-005.25
	it('reads the folder id of each copy, null when the answer names none', () => {
		const withIds = { ...GROUP, copies: [{ ...COPY, folderId: 7 }, { ...COPY, lead: 13, folderId: null }] }
		expect(readLookalikeGroup({ ...ANSWER, copies: withIds })?.copies?.copies.map((each) => each.folderId)).toEqual([7, null])
		expect(readLookalikeGroup(ANSWER)?.copies?.copies.map((each) => each.folderId)).toEqual([null, null])
		expect(readLookalikeGroup({ ...ANSWER, copies: { ...GROUP, copies: [{ ...COPY, folderId: 'x' }] } })).toBeNull()
	})

	it('reads an answer without copies', () => {
		expect(readLookalikeGroup({ ...ANSWER, copies: null })?.copies).toBeNull()
	})

	// spec: LOUPE-005.7
	it.each([
		['no object', null],
		['no lead', { ...ANSWER, lead: '12' }],
		['no counts', { ...ANSWER, notCompared: undefined }],
		['no unreadable count', { ...ANSWER, unreadable: null }],
		['a group that is no duplicate group', { ...ANSWER, copies: { copies: [{}] } }],
		['a copy without its folder kind', { ...ANSWER, copies: { ...GROUP, copies: [{ ...COPY, kind: 'holiday' }] } }],
		['similar that is no list', { ...ANSWER, similar: {} }],
		['a similar photo of an older server, without its part', { ...ANSWER, similar: [{ ...SIMILAR, part: undefined }] }],
		['a similar photo without its members', { ...ANSWER, similar: [{ ...SIMILAR, members: [20, '21'] }] }],
		['a similar photo of an older server, without its members', { ...ANSWER, similar: [{ ...SIMILAR, members: undefined }] }],
		['a similar photo with a text sidecar id', { ...ANSWER, similar: [{ ...SIMILAR, sidecarIds: ['7'] }] }],
		['a similar photo without its etag', { ...ANSWER, similar: [{ ...SIMILAR, etag: 3 }] }],
		['a similar photo with an unknown kind', { ...ANSWER, similar: [{ ...SIMILAR, kind: 'holiday' }] }],
		['a similar photo with a text offset', { ...ANSWER, similar: [{ ...SIMILAR, offset: '4' }] }],
		['a similar photo without its flags', { ...ANSWER, similar: [{ ...SIMILAR, done: 1 }] }],
		['no scope', { ...ANSWER, scope: [] }],
		['a scope part without its counts', { ...ANSWER, scope: { own: { folders: 1 } } }],
		['an unknown scope part', { ...ANSWER, scope: { cousins: { folders: 1, photos: 1 } } }],
	])('takes %s for no group', (_name, answer) => {
		expect(readLookalikeGroup(answer)).toBeNull()
	})
})

describe('closenessOf', () => {
	// spec: LOUPE-005.9
	it.each([[0, 'almost'], [4, 'almost'], [5, 'very'], [7, 'very'], [8, 'close'], [10, 'close']])('calls %i bits %s', (bits, closeness) => {
		expect(closenessOf(bits)).toBe(closeness)
	})
})

describe('the scope choice', () => {
	// spec: LOUPE-005.10
	it('switches every part on when nothing is stored', () => {
		expect(parseScopeChoice(null)).toEqual(ALL_SCOPE)
		expect(ALL_SCOPE).toEqual({ own: true, siblings: true, parent: true })
	})

	// spec: LOUPE-005.10
	it('keeps the parts switched on as a comma list and reads it back', () => {
		const choice = { own: true, siblings: false, parent: true }
		expect(scopeChoiceValue(choice)).toBe('own,parent')
		expect(parseScopeChoice('own,parent')).toEqual(choice)
		expect(parseScopeChoice(scopeChoiceValue({ own: false, siblings: false, parent: false }))).toEqual({ own: false, siblings: false, parent: false })
	})

	// spec: LOUPE-005.10
	it('ignores an unknown word', () => {
		expect(parseScopeChoice('siblings,cousins')).toEqual({ own: false, siblings: true, parent: false })
	})

	// spec: LOUPE-005.10
	it('keeps only the similar photos of the parts switched on, in their order', () => {
		const photos = [{ ...SIMILAR, fileId: 1, part: 'parent' }, { ...SIMILAR, fileId: 2, part: 'siblings' }, { ...SIMILAR, fileId: 3, part: 'own' }] as const
		const group = readLookalikeGroup({ ...ANSWER, similar: photos })!

		expect(inScope(group.similar, ALL_SCOPE).map((photo) => photo.fileId)).toEqual([1, 2, 3])
		expect(inScope(group.similar, { own: true, siblings: false, parent: true }).map((photo) => photo.fileId)).toEqual([1, 3])
		expect(inScope(group.similar, { own: false, siblings: false, parent: false })).toEqual([])
	})
})

describe('moreCount', () => {
	// spec: LOUPE-005.11
	it.each([[60, 24, 24], [60, 48, 12], [60, 60, 0], [10, 24, 0], [25, 24, 1]])('of %i cards with %i shown is %i', (total, shown, more) => {
		expect(moreCount(total, shown)).toBe(more)
	})

	// spec: LOUPE-005.11
	it('pages by 24', () => {
		expect(GROUP_PAGE).toBe(24)
	})
})

describe('otherCopies', () => {
	// spec: LOUPE-005.8
	it('counts the copies besides the shown photo, none without a group', () => {
		expect(otherCopies(readLookalikeGroup(ANSWER)!.copies)).toBe(1)
		expect(otherCopies(null)).toBe(0)
	})
})

describe('listStep', () => {
	// spec: LOUPE-005.12
	it.each([
		['ArrowRight', 1, 2],
		['ArrowDown', 1, 2],
		['ArrowLeft', 1, 0],
		['ArrowUp', 1, 0],
		['ArrowRight', 3, 3],
		['ArrowUp', 0, 0],
		['Home', 2, 0],
		['End', 0, 3],
		['Enter', 1, null],
	])('moves %s from %i to %s in a list of 4', (key, index, next) => {
		expect(listStep(key as string, index as number, 4)).toBe(next)
	})

	// spec: LOUPE-005.12
	it('moves nowhere in an empty list', () => {
		expect(listStep('ArrowRight', 0, 0)).toBeNull()
	})
})

describe('the group words', () => {
	// spec: LOUPE-005.9
	it.each([[0, '+0 s'], [4, '+4 s'], [-59, '−59 s'], [60, '+1 min'], [-240, '−4 min'], [3599, '+59 min'], [3600, '+1 h'], [-7200, '−2 h'], [86399, '+23 h'], [86400, 'other day'], [-90000, 'other day']])('says an offset of %i seconds as %s', (seconds, words) => {
		expect(offsetText(seconds)).toBe(words)
	})

	// spec: LOUPE-005.9
	it('says nothing without a capture time', () => {
		expect(offsetText(null)).toBe('')
	})

	// spec: LOUPE-005.9
	it.each([[3, 'Almost the same'], [6, 'Very close'], [9, 'Close']])('names %i bits %s', (bits, words) => {
		expect(closenessText(bits)).toBe(words)
	})

	// spec: LOUPE-005.10
	it('names each scope chip with its counts', () => {
		expect(scopeChipText('own', { folders: 1, photos: 1208 })).toBe('This folder (1,208)')
		expect(scopeChipText('siblings', { folders: 11, photos: 9412 })).toBe('Sibling folders (11 · 9,412)')
		expect(scopeChipText('parent', { folders: 1, photos: 37 })).toBe('Parent folder (37)')
	})

	// spec: LOUPE-005.10
	it('names a scope part the answer has no counts of by its words alone', () => {
		expect(scopeChipText('parent', undefined)).toBe('Parent folder')
	})
})

describe('a similar photo in words', () => {
	const photo = readLookalikeGroup(ANSWER)!.similar[0]!

	// spec: LOUPE-005.9
	it('says how close and when, or only how close without a capture time', () => {
		expect(similarLine(photo)).toBe('Almost the same · +4 s')
		expect(similarLine({ ...photo, bits: 8, offset: null })).toBe('Close')
	})

	// spec: LOUPE-005.9
	it('names the series, the lock of its folder kind and a done folder', () => {
		expect(similarMarks(photo)).toEqual(['Series'])
		expect(similarMarks({ ...photo, series: false, locked: true, kind: 'selection', done: true })).toEqual(['Locked: selection folder', 'In a done folder'])
		expect(similarMarks({ ...photo, series: false, locked: true, kind: 'slideshow' })).toEqual(['Locked: slideshow folder'])
		expect(similarMarks({ ...photo, series: false })).toEqual([])
	})
})
