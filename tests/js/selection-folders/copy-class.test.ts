// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyFacts, MemberFacts, PictureFacts } from '../../../src/selection-folders/copy-class.ts'

import { describe, expect, it } from 'vitest'
import { classify, classTotals, copiesPerOriginal, folderVerdicts, stepCounts } from '../../../src/selection-folders/copy-class.ts'

function member(fileId: number, path: string, contentHash: string | null, raw = false): MemberFacts {
	return { fileId, path, contentHash, raw }
}

function picture(...members: MemberFacts[]): PictureFacts {
	return { members }
}

const ORIGINAL = picture(member(10, '/Photos/01-city-a/IMG_3107.jpg', 'aaa'))

function copy(overrides: Partial<CopyFacts> = {}): CopyFacts {
	return {
		fileId: 1,
		folderId: 100,
		members: [member(1, '/selektion-trip-a/016-IMG_3107.jpg', 'aaa')],
		unreadable: false,
		rule: 'document-id',
		originals: [ORIGINAL],
		pixels: null,
		excluded: false,
		notACopy: false,
		...overrides,
	}
}

describe('classify', () => {
	// spec: SELFOLDERS-002.1
	it('keeps the rule the server matched by, and the found picture as the original', () => {
		const verdict = classify(copy({ rule: 'document-id' }))
		expect(verdict.rule).toBe('document-id')
		expect(verdict.original?.fileId).toBe(10)
	})

	// spec: SELFOLDERS-002.2
	it('makes a copy matched by its content hash identical', () => {
		expect(classify(copy({ rule: 'content-hash' }))).toMatchObject({ copyClass: 'identical', rule: 'content-hash', reason: null })
	})

	// spec: SELFOLDERS-002.3
	it('takes an EXIF match like any other, and no rule as no original', () => {
		expect(classify(copy({ rule: 'exif', members: [member(1, '/s/a.jpg', 'bbb')], pixels: 'differ' })).copyClass).toBe('edited')
		expect(classify(copy({ rule: null, originals: [] }))).toMatchObject({ copyClass: 'no-original', reason: 'no-match', original: null })
	})

	// spec: SELFOLDERS-002.4
	it('makes equal content hashes identical whatever rule matched', () => {
		for (const rule of ['document-id', 'content-hash', 'exif'] as const) {
			expect(classify(copy({ rule, pixels: 'differ' })).copyClass).toBe('identical')
		}
	})

	// spec: SELFOLDERS-002.5
	it('makes other bytes with equal pixels re-encoded and differing pixels edited', () => {
		const other = [member(1, '/s/a.jpg', 'bbb')]
		expect(classify(copy({ members: other, pixels: 'equal' }))).toMatchObject({ copyClass: 're-encoded', reason: null })
		expect(classify(copy({ members: other, pixels: 'differ' }))).toMatchObject({ copyClass: 'edited', reason: 'pixels-differ' })
	})

	// spec: SELFOLDERS-002.6
	it('makes a pair without comparable pixels edited, also when no pixel hash was taken', () => {
		const other = [member(1, '/s/a.jpg', 'bbb')]
		expect(classify(copy({ members: other, pixels: 'not-comparable' }))).toMatchObject({ copyClass: 'edited', reason: 'not-comparable' })
		expect(classify(copy({ members: other, pixels: null }))).toMatchObject({ copyClass: 'edited', reason: 'not-comparable' })
	})

	// spec: SELFOLDERS-002.6
	it('never treats two missing content hashes as equal', () => {
		const verdict = classify(copy({ members: [member(1, '/s/a.jpg', null)], originals: [picture(member(10, '/p/a.jpg', null))] }))
		expect(verdict).toMatchObject({ copyClass: 'edited', reason: 'not-comparable' })
	})

	// spec: SELFOLDERS-002.7
	it('makes a copy whose original has only a RAW DNG only, its RAW the original', () => {
		const verdict = classify(copy({ rule: 'exif', originals: [picture(member(20, '/p/IMG_1.dng', 'ccc', true))] }))
		expect(verdict).toMatchObject({ copyClass: 'dng-only', reason: null })
		expect(verdict.original?.fileId).toBe(20)
	})

	// spec: SELFOLDERS-002.8
	it('makes a copy no rule matched no original', () => {
		expect(classify(copy({ rule: 'exif', originals: [] }))).toMatchObject({ copyClass: 'no-original', reason: 'no-match' })
	})

	// spec: SELFOLDERS-002.9
	it('makes two pictures found by DocumentID or EXIF ambiguous', () => {
		const two = [ORIGINAL, picture(member(11, '/Photos/b/IMG_3107.jpg', 'aaa'))]
		for (const rule of ['document-id', 'exif'] as const) {
			expect(classify(copy({ rule, originals: two }))).toMatchObject({ copyClass: 'no-original', reason: 'ambiguous', original: null })
		}
	})

	// spec: SELFOLDERS-002.10
	it('takes several pictures of one content hash as one original, the first by path', () => {
		const two = [picture(member(12, '/Photos/z/IMG.jpg', 'aaa')), picture(member(11, '/Photos/b/IMG.jpg', 'aaa'))]
		const verdict = classify(copy({ rule: 'content-hash', originals: two }))
		expect(verdict).toMatchObject({ copyClass: 'identical', originalCount: 2 })
		expect(verdict.original?.fileId).toBe(11)
	})

	// spec: SELFOLDERS-002.12
	it('makes a copy with a RAW member identical only when every member has an equal one', () => {
		const original = picture(member(10, '/p/IMG.jpg', 'aaa'), member(11, '/p/IMG.dng', 'raw1', true))
		const equal = [member(1, '/s/IMG.jpg', 'aaa'), member(2, '/s/IMG.dng', 'raw1', true)]
		const otherRaw = [member(1, '/s/IMG.jpg', 'aaa'), member(2, '/s/IMG.dng', 'raw2', true)]
		expect(classify(copy({ members: equal, originals: [original] })).copyClass).toBe('identical')
		expect(classify(copy({ members: otherRaw, originals: [original], pixels: 'equal' }))).toMatchObject({ copyClass: 'edited', reason: 'raw-differs' })
	})

	// spec: SELFOLDERS-002.18
	it('makes an unreadable copy no original, before any rule', () => {
		expect(classify(copy({ unreadable: true }))).toMatchObject({ copyClass: 'no-original', reason: 'unreadable', original: null })
	})

	// spec: SELFOLDERS-003.8
	it('makes a matched pair marked not a copy no original and keeps its original for the undo', () => {
		const verdict = classify(copy({ notACopy: true }))
		expect(verdict).toMatchObject({ copyClass: 'no-original', reason: 'not-a-copy' })
		expect(verdict.original?.fileId).toBe(10)
		expect(classify(copy({ notACopy: true, rule: null, originals: [] })).reason).toBe('no-match')
	})
})

describe('copiesPerOriginal', () => {
	// spec: SELFOLDERS-002.11
	it('counts the copies of one folder that share an original, each keeping its class', () => {
		const identical = copy({ fileId: 1 })
		const edited = copy({ fileId: 2, members: [member(2, '/s/b.jpg', 'bbb')], pixels: 'differ' })
		const verdicts = folderVerdicts([identical, edited, copy({ fileId: 3, rule: null, originals: [] })])
		expect(verdicts.map((v) => v.copyClass)).toEqual(['identical', 'edited', 'no-original'])
		expect(verdicts.map((v) => v.copyCount)).toEqual([2, 2, 1])
		expect(copiesPerOriginal(verdicts).get(10)).toBe(2)
	})
})

describe('classTotals and stepCounts', () => {
	const verdicts = folderVerdicts([
		copy({ fileId: 1 }),
		copy({ fileId: 2, members: [member(2, '/s/b.jpg', 'bbb')], pixels: 'equal', originals: [picture(member(12, '/p/b.jpg', 'x'))] }),
		copy({ fileId: 3, members: [member(3, '/s/c.jpg', 'ccc')], pixels: 'differ', originals: [picture(member(13, '/p/c.jpg', 'y'))] }),
		copy({ fileId: 4, originals: [picture(member(14, '/p/d.dng', 'z', true))] }),
		copy({ fileId: 5, rule: null, originals: [] }),
	])

	// spec: SELFOLDERS-003.1
	it('counts every class in the bar order', () => {
		expect(classTotals(verdicts)).toEqual({ identical: 1, 're-encoded': 1, edited: 1, 'dng-only': 1, 'no-original': 1 })
		expect(classTotals([])).toEqual({ identical: 0, 're-encoded': 0, edited: 0, 'dng-only': 0, 'no-original': 0 })
	})

	// spec: SELFOLDERS-003.7
	it('leaves an excluded pair out of the step counts', () => {
		expect(stepCounts(verdicts)).toEqual({ tag: 5, trash: 2 })
		const excluded = folderVerdicts([copy({ fileId: 1, excluded: true }), copy({ fileId: 9, rule: null, originals: [] })])
		expect(stepCounts(excluded)).toEqual({ tag: 1, trash: 0 })
	})

	// spec: SELFOLDERS-003.8
	it('drops the trash count but keeps the tag count for a pair marked not a copy', () => {
		const marked = folderVerdicts([copy({ fileId: 1, notACopy: true })])
		expect(stepCounts(marked)).toEqual({ tag: 1, trash: 0 })
	})
})
